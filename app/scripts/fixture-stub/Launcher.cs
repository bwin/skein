// Windows launcher for the Claude CLI stub. Node refuses to spawn a .cmd file
// without a shell, and the server spawns CLAUDE_BIN directly, so the stub needs
// a real .exe. serve-fixture.mjs compiles this with the .NET Framework csc.exe
// that ships with Windows, replacing the @...@ markers. The child inherits
// stdin, stdout and stderr.
using System;
using System.Diagnostics;
using System.Text;

static class Launcher
{
    static string Quote(string value)
    {
        if (value.Length > 0 && value.IndexOfAny(new[] { ' ', '\t', '"' }) < 0) return value;
        var sb = new StringBuilder("\"");
        int slashes = 0;
        foreach (char c in value)
        {
            if (c == '\\') { slashes++; continue; }
            if (c == '"') { sb.Append('\\', slashes * 2 + 1); sb.Append('"'); }
            else { sb.Append('\\', slashes); sb.Append(c); }
            slashes = 0;
        }
        sb.Append('\\', slashes * 2);
        sb.Append('"');
        return sb.ToString();
    }

    static int Main(string[] args)
    {
        var psi = new ProcessStartInfo(@"@NODE@");
        psi.UseShellExecute = false;
        var line = new StringBuilder(Quote(@"@STUB@"));
        foreach (var arg in args) { line.Append(' '); line.Append(Quote(arg)); }
        psi.Arguments = line.ToString();
        psi.EnvironmentVariables["SKEIN_FIXTURE_STUB_LOG"] = @"@LOG@";
        using (var process = Process.Start(psi))
        {
            process.WaitForExit();
            return process.ExitCode;
        }
    }
}
