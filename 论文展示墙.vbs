' Silent zero-console desktop app launcher for the Exhibition Paper Wall.
' Opens consolidated index.html directly in Edge/Chrome --app mode (no CMD window, no server, no address bar).
Option Explicit

Dim fso, shell, dir, htmlPath, rawUrl, encodedUrl, browserPath
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

dir = fso.GetParentFolderName(WScript.ScriptFullName)
htmlPath = fso.BuildPath(dir, "index.html")
rawUrl = "file:///" & Replace(htmlPath, "\", "/")

Function EncodeFileUri(u)
  On Error Resume Next
  Dim doc
  Set doc = CreateObject("htmlfile")
  EncodeFileUri = doc.parentWindow.encodeURI(u)
  If Err.Number <> 0 Or EncodeFileUri = "" Then
    EncodeFileUri = u
  End If
  On Error GoTo 0
End Function

Function FindBrowser()
  Dim candidates, i, p
  candidates = Array( _
    shell.ExpandEnvironmentStrings("%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"), _
    shell.ExpandEnvironmentStrings("%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"), _
    shell.ExpandEnvironmentStrings("%ProgramFiles%\Google\Chrome\Application\chrome.exe"), _
    shell.ExpandEnvironmentStrings("%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"), _
    shell.ExpandEnvironmentStrings("%LocalAppData%\Google\Chrome\Application\chrome.exe") _
  )
  For i = 0 To UBound(candidates)
    p = candidates(i)
    If fso.FileExists(p) Then
      FindBrowser = p
      Exit Function
    End If
  Next
  FindBrowser = ""
End Function

encodedUrl = EncodeFileUri(rawUrl)
browserPath = FindBrowser()
If browserPath <> "" Then
  shell.Run """" & browserPath & """ --app=""" & encodedUrl & """ --window-size=1440,920", 1, False
Else
  shell.Run """" & htmlPath & """", 1, False
End If
