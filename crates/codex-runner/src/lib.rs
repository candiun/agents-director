//! Codex app-server transport for a local child process.

use serde_json::{Value, json};
use std::{io, path::Path, process::Stdio, time::Duration};
use tokio::{
    io::{AsyncBufReadExt, AsyncWriteExt, BufReader},
    process::Command,
    time::timeout,
};

/// Check protocol compatibility without opening a thread or sending a model prompt.
pub async fn probe(executable: &Path) -> io::Result<String> {
    let profile = tempfile::tempdir()?;
    let mut child = Command::new(executable)
        .args(["app-server", "--listen", "stdio://"])
        .env("CODEX_HOME", profile.path())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .kill_on_drop(true)
        .spawn()?;
    let mut stdin = child
        .stdin
        .take()
        .ok_or_else(|| io::Error::other("missing stdin"))?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| io::Error::other("missing stdout"))?;
    let mut lines = BufReader::new(stdout).lines();
    let result = timeout(Duration::from_secs(10), async {
        let request = json!({
            "id": 1, "method": "initialize",
            "params": { "clientInfo": { "name": "agents_director", "version": env!("CARGO_PKG_VERSION") } }
        });
        stdin.write_all(format!("{request}\n").as_bytes()).await?;
        while let Some(line) = lines.next_line().await? {
            let message: Value = serde_json::from_str(&line)?;
            if message["id"] != 1 {
                continue;
            }
            let agent = message["result"]["userAgent"].as_str().ok_or_else(|| {
                io::Error::new(io::ErrorKind::InvalidData, "Codex rejected initialization or returned an incompatible response")
            })?;
            stdin.write_all(b"{\"method\":\"initialized\"}\n").await?;
            return Ok(agent.to_owned());
        }
        Err(io::Error::new(io::ErrorKind::UnexpectedEof, "Codex exited before initialization"))
    }).await;
    drop(stdin);
    match timeout(Duration::from_secs(1), async {
        tokio::io::copy(&mut lines.into_inner(), &mut tokio::io::sink()).await?;
        child.wait().await
    })
    .await
    {
        Ok(status) => {
            status?;
        }
        Err(_) => child.kill().await?,
    }
    result.map_err(|_| io::Error::new(io::ErrorKind::TimedOut, "Codex initialization timed out"))?
}
