using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Win32;

internal static class Program
{
    private static readonly string LogFile = Path.Combine(Path.GetTempPath(), "TYCL-cleanup.log");

    private static void Log(string message)
    {
        try
        {
            File.AppendAllText(LogFile, "[" + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + "] " + message + Environment.NewLine, Encoding.UTF8);
        }
        catch { }
    }

    private static void DeleteDirectory(string path)
    {
        if (string.IsNullOrWhiteSpace(path) || !Directory.Exists(path)) return;
        try
        {
            foreach (var file in Directory.EnumerateFiles(path, "*", SearchOption.AllDirectories))
            {
                try { File.SetAttributes(file, FileAttributes.Normal); } catch { }
            }
            Directory.Delete(path, true);
            Log("deleted dir: " + path);
        }
        catch (Exception error)
        {
            Log("failed dir: " + path + " :: " + error.Message);
        }
    }

    private static void DeleteFile(string path)
    {
        try
        {
            if (!File.Exists(path)) return;
            File.SetAttributes(path, FileAttributes.Normal);
            File.Delete(path);
            Log("deleted file: " + path);
        }
        catch (Exception error)
        {
            Log("failed file: " + path + " :: " + error.Message);
        }
    }

    private static string ReadGameDir(string settingsFile)
    {
        try
        {
            if (!File.Exists(settingsFile)) return "";
            var json = File.ReadAllText(settingsFile, Encoding.UTF8);
            var match = Regex.Match(json, "\"gameDir\"\\s*:\\s*\"((?:\\\\.|[^\"])*)\"");
            if (!match.Success) return "";
            return Regex.Unescape(match.Groups[1].Value);
        }
        catch
        {
            return "";
        }
    }

    private static void RemoveUninstallKeys()
    {
        foreach (var root in new[] { Registry.CurrentUser, Registry.LocalMachine })
        {
            try
            {
                using (var uninstall = root.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall"))
                {
                    if (uninstall == null) continue;
                    foreach (var name in uninstall.GetSubKeyNames())
                    {
                        try
                        {
                            using (var key = uninstall.OpenSubKey(name))
                            {
                                var display = key == null ? "" : Convert.ToString(key.GetValue("DisplayName"));
                                if (display == null || display.IndexOf("TYCL", StringComparison.OrdinalIgnoreCase) < 0) continue;
                                uninstall.DeleteSubKeyTree(name, false);
                                Log("removed uninstall key: " + name);
                            }
                        }
                        catch (Exception error)
                        {
                            Log("failed uninstall key: " + name + " :: " + error.Message);
                        }
                    }
                }
            }
            catch (Exception error)
            {
                Log("failed uninstall root: " + root.Name + " :: " + error.Message);
            }
        }
    }

    private static void KillRunning()
    {
        foreach (var process in Process.GetProcesses().Where(p =>
            string.Equals(p.ProcessName, "TYCL", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(p.ProcessName, "bore", StringComparison.OrdinalIgnoreCase)))
        {
            try
            {
                process.Kill();
                process.WaitForExit(3000);
                Log("killed: " + process.ProcessName + " " + process.Id);
            }
            catch { }
        }
        System.Threading.Thread.Sleep(800);
    }

    private static void Main(string[] args)
    {
        try { Console.OutputEncoding = Encoding.UTF8; } catch { }
        Console.Title = "TYCL 清理工具";
        Console.WriteLine("========================================");
        Console.WriteLine("  TYCL 清理工具");
        Console.WriteLine("========================================");
        Console.WriteLine();
        Console.WriteLine("将删除：");
        Console.WriteLine("  - TYCL 账户、令牌、设置、缓存、日志、皮肤");
        Console.WriteLine("  - TYCL 的实例列表和 tycl-instances 实例目录");
        Console.WriteLine("  - 已安装的 TYCL 程序、快捷方式和卸载注册表");
        Console.WriteLine("  - 联机组件、运行时和临时文件");
        Console.WriteLine();
        Console.WriteLine("不会删除：Minecraft 的 assets、libraries、versions 公共文件。");
        Console.WriteLine("此操作不可恢复。");
        Console.WriteLine();

        if (!args.Any(arg => string.Equals(arg, "--yes", StringComparison.OrdinalIgnoreCase)))
        {
            Console.Write("确认清理请输入 DELETE：");
            var answer = Console.ReadLine();
            if (!string.Equals((answer ?? "").Trim(), "DELETE", StringComparison.OrdinalIgnoreCase))
            {
                Console.WriteLine("已取消。");
                Console.WriteLine("按任意键退出…");
                try { Console.ReadKey(true); } catch { }
                return;
            }
        }

        Console.WriteLine("正在关闭 TYCL…");
        KillRunning();

        var appData = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData);
        var localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        var commonData = Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData);
        var publicDir = Environment.GetEnvironmentVariable("PUBLIC") ?? @"C:\Users\Public";
        var tyclData = Path.Combine(appData, "TYCL");
        var gameDir = ReadGameDir(Path.Combine(tyclData, "settings.json"));

        Console.WriteLine("正在删除启动器数据…");
        DeleteDirectory(tyclData);
        DeleteDirectory(Path.Combine(localAppData, "Programs", "TYCL"));
        DeleteDirectory(Path.Combine(commonData, "TYCL"));
        DeleteDirectory(Path.Combine(publicDir, "TYCL"));

        if (!string.IsNullOrWhiteSpace(gameDir))
        {
            Console.WriteLine("正在删除 TYCL 实例…");
            DeleteDirectory(Path.Combine(gameDir, "tycl-instances"));
            DeleteDirectory(Path.Combine(gameDir, "tycl-crash-reports"));
        }

        Console.WriteLine("正在删除快捷方式…");
        DeleteFile(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "TYCL.lnk"));
        DeleteDirectory(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "TYCL"));

        Console.WriteLine("正在清理注册表…");
        RemoveUninstallKeys();
        foreach (var key in new[] { @"Software\TYCL", @"Software\Classes\tycl" })
        {
            try { Registry.CurrentUser.DeleteSubKeyTree(key, false); } catch { }
        }

        try
        {
            foreach (var file in Directory.EnumerateFiles(Path.GetTempPath(), "tycl-*", SearchOption.TopDirectoryOnly))
            {
                try { DeleteFile(file); } catch { }
            }
        }
        catch { }

        Console.WriteLine();
        Console.WriteLine("清理完成。日志：" + LogFile);
        Console.WriteLine("按任意键退出…");
        try { Console.ReadKey(true); } catch { }
    }
}
