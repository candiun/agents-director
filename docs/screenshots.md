# README screenshots

The images in `media/screenshots/` show real application views. Keep them free of private files, account details and credentials. Use example documents and review each image before publication.

## Browser preview

For visual checks of the frontend, run `npm run dev` and open `http://127.0.0.1:1420/` in a browser automation session. Navigate through the interface, then capture the viewport with the browser's screenshot command. The screenshots used during development were captured this way using `tab.screenshot({ format: 'png' })` at a 1200 × 762 viewport and 2× device scale.

The browser preview does not have Tauri's native file, provider or AI APIs. It is suitable for screenshots of reachable static views, such as Playground instruction editing and diffs, but not for demonstrating native file workflows or generated responses. Do not fabricate those states.

The three Playground screenshots can be recaptured through omp's JavaScript `eval` browser session after starting Vite. This uses the visible controls, not injected app state:

```js
const tab = await browser.open({
  name: "readme-playground",
  app: "chromium",
  url: "http://127.0.0.1:1420/",
  viewport: { width: 1200, height: 762, deviceScaleFactor: 2 },
});
await tab.click('button[aria-label="Playground (⌥⌘5)"]');
if (await tab.isVisible('button[aria-label="Close introduction"]')) {
  await tab.click('button[aria-label="Close introduction"]');
}
await Bun.write("media/screenshots/playground-home.png", Bun.file(await tab.screenshot({ format: "png" })));
await tab.click('button[aria-label="New playground"]');
if (await tab.isVisible("text/Dismiss")) await tab.click("text/Dismiss");
await tab.click("text/Custom text");
await tab.fill('[aria-label="Candidate A"]', "# Architecture\n\n- Prefer composition.\n- Use protocols for services.\n- Write focused tests.");
await tab.click("text/Custom text");
await tab.fill('[aria-label="Candidate B"]', "# Architecture\n\n- Prefer composition.\n- Add protocols only when needed.\n- Write focused tests.");
await tab.click('textarea[aria-label="Task"]');
await tab.type('textarea[aria-label="Task"]', "Implement an image cache for a desktop app.");
await tab.waitForText("~18 tokens");
await Bun.write("media/screenshots/playground-comparison.png", Bun.file(await tab.screenshot({ format: "png" })));
await tab.click('button[aria-label="Diff instructions A and B"]');
await Bun.write("media/screenshots/playground-diff.png", Bun.file(await tab.screenshot({ format: "png" })));
await tab.close();
```

## Desktop capture

For file operations, the reference insertion flow, and actual AI responses, use the real macOS application. `bash scripts/capture-screenshots.sh --help` describes the prerequisites and the guided capture sequence for the six README images. The script creates example files in a private temporary directory and captures selected windows; it does not drive the app or automatically replace repository images.

The current reference, insertion, and AI assistant images were captured from a separate development instance using macOS accessibility controls and `screencapture -l <window-id>`. That instance used a unique application identifier, a separate Vite origin, and built-in sample documents. Its local LM Studio provider used no API key. Review the resulting image before replacing an asset; selecting a different app window can expose unrelated content.

Use a dedicated macOS demo account and its own keychain. A separate home directory or app bundle identifier alone does not isolate provider credentials. Configure a real provider only in that account if responses are needed, and never include credentials, personal data, or provider settings in screenshots. Remote inference sends the example content to the provider and may incur charges.

Review each captured image for accuracy and privacy, then copy approved PNGs into `media/screenshots/` using the existing filenames. If a required feature cannot be exercised, leave its previous image in place rather than substituting a simulated result. Delete the temporary capture directory when it is no longer needed.
