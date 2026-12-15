' Starts the MailDesk Flask backend in the background (no console window).
' Output and errors are written to backend\server.log.
' FLASK_DEBUG=0 here overrides .env so the debugger/reloader is off
' for this background run (running "python app.py" by hand is unchanged).

Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

backendDir = fso.GetParentFolderName(WScript.ScriptFullName)
pythonExe = backendDir & "\venv\Scripts\python.exe"
logFile = backendDir & "\server.log"

shell.CurrentDirectory = backendDir
shell.Environment("PROCESS")("FLASK_DEBUG") = "0"
shell.Environment("PROCESS")("PYTHONUNBUFFERED") = "1"

' 0 = hidden window, False = don't wait
shell.Run "cmd /c """"" & pythonExe & """ app.py >> """ & logFile & """ 2>&1""", 0, False
