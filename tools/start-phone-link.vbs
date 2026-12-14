' Starts the MailDesk phone link (Cloudflare tunnel) hidden in the background.
' The https://....trycloudflare.com address is written to backend\logs\tunnel.log
' and to backend\logs\phone-link.txt (see tools\show-phone-link.ps1).
Set fso = CreateObject("Scripting.FileSystemObject")
root = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
exe = root & "\tools\cloudflared.exe"
logs = root & "\backend\logs"
If Not fso.FolderExists(logs) Then fso.CreateFolder(logs)
If fso.FileExists(logs & "\tunnel.log") Then fso.DeleteFile(logs & "\tunnel.log")
cmd = """" & exe & """ tunnel --no-autoupdate --url http://localhost:5055 --logfile """ & logs & "\tunnel.log"""
CreateObject("WScript.Shell").Run cmd, 0, False
