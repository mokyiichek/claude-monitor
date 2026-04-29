Set WshShell = CreateObject("WScript.Shell")
WshShell.CurrentDirectory = "C:\Users\User\claude-monitor"
WshShell.Run """C:\Program Files\nodejs\node.exe"" server.js", 0, False
