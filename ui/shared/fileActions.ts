import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { library } from "../library";

export const copyFilePath = writeText;
export const showFileInManager = library.revealFile;
export const showFileInManagerLabel = /mac/i.test(navigator.platform)
  ? "Show in Finder"
  : /win/i.test(navigator.platform)
    ? "Show in File Explorer"
    : "Show in file manager";
