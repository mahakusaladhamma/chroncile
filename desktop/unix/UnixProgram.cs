using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using Microsoft.Extensions.Hosting;

// macOS and Linux launcher. The Windows build has a tray icon; here the terminal window is the
// control panel: it shows the address, takes a few one-letter commands, and closing it quits.
internal static partial class Program
{
    internal static readonly FileProviderCredentials ApiKeys = new();
    private static IHost? lanHost;
    private static LanEndpoint? lanEndpoint;

    private static int Main(string[] args)
    {
        if (RunTestMode(args) is { } testResult) return testResult;
        switch (args)
        {
            case ["--help"] or ["-h"]:
                PrintHelp();
                return 0;
            case ["--set-key", var provider]:
                return SetKey(provider) ? 0 : 1;
            case ["--remove-key", var provider]:
                return RemoveKey(provider) ? 0 : 1;
            case [] or ["--no-browser"] or ["--lan"] or ["--lan", "--no-browser"] or ["--no-browser", "--lan"]:
                return Run(openBrowser: !args.Contains("--no-browser"), shareLan: args.Contains("--lan"));
            default:
                Console.Error.WriteLine("Unknown option. Run ChronicleDesk --help for the list.");
                return 2;
        }
    }

    private static int Run(bool openBrowser, bool shareLan)
    {
        if (IsChronicleDesk())
        {
            Console.WriteLine("ChronicleDesk is already running at " + Url);
            if (openBrowser) Open(Url);
            return 0;
        }
        IHost host;
        try
        {
            host = CreateHost(Port);
            host.StartAsync().GetAwaiter().GetResult();
        }
        catch (Exception ex) when (ex is IOException or System.Net.Sockets.SocketException)
        {
            Console.Error.WriteLine("Port " + Port + " is already in use or unavailable. Close the other app using it and start ChronicleDesk again. Your saves have not changed.");
            return 1;
        }
        using (host)
        {
            var lifetime = (IHostApplicationLifetime)host.Services.GetService(typeof(IHostApplicationLifetime))!;
            // Closing the terminal window sends SIGHUP; quit then so the port is free for the next start.
            using var hangup = PosixSignalRegistration.Create(PosixSignal.SIGHUP, context =>
            {
                context.Cancel = true;
                lifetime.StopApplication();
            });
            Console.WriteLine();
            Console.WriteLine("  ChronicleDesk " + typeof(Program).Assembly.GetName().Version?.ToString(3) + " is running at " + Url);
            Console.WriteLine("  Keep this window open while you play. Close it (or press Ctrl+C) to quit.");
            Console.WriteLine();
            if (shareLan) StartLan();
            if (openBrowser) Open(Url);
            if (!Console.IsInputRedirected)
            {
                PrintCommands();
                var commands = new Thread(() => CommandLoop(lifetime)) { IsBackground = true, Name = "ChronicleDesk commands" };
                commands.Start();
            }
            host.WaitForShutdown();
            StopLan();
        }
        return 0;
    }

    private static void PrintCommands()
    {
        Console.WriteLine("  Commands: [o] open in browser  [l] share guest page on LAN  [k] API keys  [q] quit");
        Console.WriteLine();
    }

    private static void CommandLoop(IHostApplicationLifetime lifetime)
    {
        while (!lifetime.ApplicationStopping.IsCancellationRequested)
        {
            string? line;
            try { line = Console.ReadLine(); }
            catch (IOException) { return; }
            if (line is null) return; // The terminal went away; Ctrl+C or closing the window still quits.
            switch (line.Trim().ToLowerInvariant())
            {
                case "o": Open(Url); break;
                case "l": if (lanHost is null) StartLan(); else StopLan(); break;
                case "k": KeyMenu(); break;
                case "q": lifetime.StopApplication(); return;
                case "": break;
                default: PrintCommands(); break;
            }
        }
    }

    private static void StartLan()
    {
        if (lanHost is not null) return;
        LanEndpoint[] endpoints;
        try { endpoints = LanEndpoint.Available(); }
        catch (System.Net.NetworkInformation.NetworkInformationException) { endpoints = []; }
        if (endpoints.Length == 0) { Console.WriteLine("  No private IPv4 address found. LAN sharing is off."); return; }
        foreach (var endpoint in endpoints)
        {
            IHost? candidate = null;
            try
            {
                candidate = CreateHost(Port, endpoint);
                candidate.StartAsync().GetAwaiter().GetResult();
                lanHost = candidate;
                lanEndpoint = endpoint;
                Console.WriteLine("  LAN sharing on: " + endpoint.Url(Port) + " (" + endpoint.Name + ")");
                Console.WriteLine("  Only use this on a trusted private network. The page uses HTTP; no AI bridge or saved tables are served.");
                Console.WriteLine("  Type l again to stop sharing.");
                return;
            }
            catch (Exception ex) when (ex is IOException or System.Net.Sockets.SocketException)
            {
                candidate?.Dispose();
            }
        }
        Console.WriteLine("  The LAN address or port is unavailable. Local play is still available.");
    }

    private static void StopLan()
    {
        if (lanHost is null) return;
        using var stop = new CancellationTokenSource(TimeSpan.FromSeconds(2));
        try { lanHost.StopAsync(stop.Token).GetAwaiter().GetResult(); }
        catch (OperationCanceledException) { }
        finally
        {
            lanHost.Dispose();
            lanHost = null;
            Console.WriteLine("  LAN sharing on " + lanEndpoint?.Address + " stopped.");
            lanEndpoint = null;
        }
    }

    private static void KeyMenu()
    {
        Console.WriteLine("  OpenAI key: " + (ApiKeys.Has("openai") ? "set" : "not set") +
            "   Anthropic key: " + (ApiKeys.Has("anthropic") ? "set" : "not set"));
        Console.Write("  [1] set OpenAI  [2] set Anthropic  [3] remove OpenAI  [4] remove Anthropic  [Enter] back: ");
        switch (Console.ReadLine()?.Trim())
        {
            case "1": SetKey("openai"); break;
            case "2": SetKey("anthropic"); break;
            case "3": RemoveKey("openai"); break;
            case "4": RemoveKey("anthropic"); break;
        }
    }

    private static bool SetKey(string provider)
    {
        if (!FileProviderCredentials.IsProvider(provider))
        {
            Console.Error.WriteLine("Use openai or anthropic.");
            return false;
        }
        Console.Write("  Paste the " + Label(provider) + " API key (hidden) and press Enter: ");
        var key = ReadSecret().Trim();
        if (!FileProviderCredentials.IsValidKey(key))
        {
            Console.Error.WriteLine("  The key format is not recognized. Paste only the API key.");
            return false;
        }
        try
        {
            ApiKeys.Set(provider, key);
            Console.WriteLine("  Saved to " + FileProviderCredentials.FilePath + " (readable only by you). It is never sent to the browser.");
            return true;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Console.Error.WriteLine("  Could not store this API key: " + ex.Message);
            return false;
        }
    }

    private static bool RemoveKey(string provider)
    {
        if (!FileProviderCredentials.IsProvider(provider))
        {
            Console.Error.WriteLine("Use openai or anthropic.");
            return false;
        }
        try
        {
            ApiKeys.Remove(provider);
            Console.WriteLine("  The stored " + Label(provider) + " key was removed.");
            return true;
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
        {
            Console.Error.WriteLine("  Could not remove this key: " + ex.Message);
            return false;
        }
    }

    private static string Label(string provider) => provider == "openai" ? "OpenAI" : "Anthropic";

    private static string ReadSecret()
    {
        if (Console.IsInputRedirected) return Console.ReadLine() ?? "";
        var text = new StringBuilder();
        while (true)
        {
            var key = Console.ReadKey(intercept: true);
            if (key.Key == ConsoleKey.Enter) break;
            if (key.Key == ConsoleKey.Backspace) { if (text.Length > 0) text.Length--; continue; }
            if (!char.IsControl(key.KeyChar) && text.Length < 1024) text.Append(key.KeyChar);
        }
        Console.WriteLine();
        return text.ToString();
    }

    private static void PrintHelp()
    {
        Console.WriteLine("""
            ChronicleDesk for macOS and Linux

              ChronicleDesk                  Start the app and open it in your browser.
              ChronicleDesk --no-browser     Start without opening a browser tab.
              ChronicleDesk --lan            Also share the guest page on your local network.
              ChronicleDesk --set-key openai|anthropic
                                             Store a cloud model API key (read from the terminal).
              ChronicleDesk --remove-key openai|anthropic

            The app serves http://127.0.0.1:4173/ while it runs. Close the terminal window or press Ctrl+C to quit.
            OPENAI_API_KEY and ANTHROPIC_API_KEY are used when no key is stored.
            """);
    }

    internal static void Open(string address)
    {
        // xdg-open on Linux and open on macOS; .NET picks the right one for UseShellExecute.
        try { Process.Start(new ProcessStartInfo(address) { UseShellExecute = true })?.Dispose(); }
        catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or InvalidOperationException)
        {
            Console.WriteLine("  Open this address in your browser: " + address);
        }
    }
}
