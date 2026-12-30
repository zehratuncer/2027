Set WshShell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
electronExe = scriptDir & "\node_modules\electron\dist\electron.exe"

' Terminal penceresi açmadan arka planda sessizce başlat
WshShell.CurrentDirectory = scriptDir
WshShell.Run """" & electronExe & """ """ & scriptDir & """", 0, False
