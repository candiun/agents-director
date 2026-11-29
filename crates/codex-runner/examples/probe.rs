use std::{env, io, path::PathBuf};

fn main() -> io::Result<()> {
    let executable = env::args_os()
        .nth(1)
        .map(PathBuf::from)
        .unwrap_or_else(|| "codex".into());
    let runtime = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()?;
    println!("{}", runtime.block_on(codex_runner::probe(&executable))?);
    Ok(())
}
