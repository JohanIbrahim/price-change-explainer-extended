// POST /api/setup/browse - opens the Windows folder picker on this computer and returns the chosen folder.
// The app runs on the user's own computer, so the picker appears on their screen.
import { execFile } from 'node:child_process'

const SCRIPT = 'Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; '
  + '$d.ShowNewFolderButton = $false; if ($d.ShowDialog() -eq "OK") { [Console]::Out.Write($d.SelectedPath) }'

export default defineEventHandler(async (event) => {
  requireSetupAccess(event)
  if (process.platform !== 'win32') return { path: '', message: 'Type the folder path instead.' }
  const path = await new Promise<string>((resolve) => {
    execFile('powershell.exe', ['-NoProfile', '-STA', '-Command', SCRIPT], { timeout: 300_000, windowsHide: true },
      (_error, stdout) => resolve(String(stdout || '').trim()))
  })
  return { path }
})
