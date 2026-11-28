using System;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace PizzaCalculator
{
    internal static class Program
    {
        [STAThread]
        private static void Main()
        {
            try
            {
                Log("Main start");
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new MainForm());
                Log("Main exit");
            }
            catch (Exception ex)
            {
                Log("FATAL: " + ex);
                throw;
            }
        }

        internal static void Log(string message)
        {
            // The diagnostic log is enabled only through an environment variable,
            // so regular users do not end up with log files.
            var path = Environment.GetEnvironmentVariable("PIZZA_LOG_PATH");
            if (string.IsNullOrEmpty(path)) return;
            try
            {
                System.IO.File.AppendAllText(
                    path, DateTime.Now.ToString("HH:mm:ss.fff") + " " + message + "\r\n");
            }
            catch { /* ignore */ }
        }

        internal static bool SystemUsesDarkTheme()
        {
            try
            {
                using (var key = Microsoft.Win32.Registry.CurrentUser.OpenSubKey(
                    @"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize"))
                {
                    var v = key == null ? null : key.GetValue("AppsUseLightTheme");
                    if (v is int)
                        return (int)v == 0;
                    return false;
                }
            }
            catch { return false; }
        }
    }

    internal sealed class MainForm : Form
    {
        private const string VirtualHost = "pizza.local";
        private readonly WebView2 _webView;
        private bool _centered;
        private bool _userResized;
        private bool _initFailed;
        private bool _loaded;

        public MainForm()
        {
            Text = UiStrings.WindowTitle;
            var wa = Screen.PrimaryScreen.WorkingArea;
            Width = Math.Min(ScaleDpi(1180), wa.Width - 24);
            Height = Math.Min(ScaleDpi(560), wa.Height - 24);
            StartPosition = FormStartPosition.CenterScreen;
            MinimumSize = new Size(ScaleDpi(560), ScaleDpi(340));

            try
            {
                var ico = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
                if (ico != null) Icon = ico;
            }
            catch { /* keep default icon */ }

            _webView = new WebView2
            {
                Dock = DockStyle.Fill,
                DefaultBackgroundColor = Program.SystemUsesDarkTheme()
                    ? Color.FromArgb(32, 32, 32)
                    : Color.FromArgb(243, 243, 243)
            };
            Controls.Add(_webView);

            _webView.CoreWebView2InitializationCompleted += OnCoreInitialized;
            // The user resized the window manually, so stop fitting it automatically.
            ResizeEnd += delegate { _userResized = true; };
            InitializeWebView();
        }

        private async void InitializeWebView()
        {
            try
            {
                // The browser profile must not live in the program folder:
                // otherwise an uninstall or a folder move leaves cookies and history behind.
                var dataFolder = Environment.GetEnvironmentVariable("PIZZA_DATA_DIR");
                if (string.IsNullOrEmpty(dataFolder))
                {
                    dataFolder = Path.Combine(
                        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                        "PizzaCalculator", "WebView2");
                }
                Program.Log("Init: dataFolder=" + dataFolder);
                Directory.CreateDirectory(dataFolder);
                Program.Log("Init: folder ok");

                var env = await CoreWebView2Environment.CreateAsync(null, dataFolder);
                Program.Log("Init: environment ok");
                await _webView.EnsureCoreWebView2Async(env);
                Program.Log("Init: EnsureCoreWebView2Async returned");
            }
            catch (Exception ex)
            {
                Program.Log("Init failed: " + ex);
                ShowInitError(ex);
            }
        }

        private void ShowInitError(Exception ex)
        {
            Program.Log("ShowInitError: " + (ex == null ? "null" : ex.ToString()));
            if (_initFailed) return;
            _initFailed = true;

            var message = UiStrings.InitError(
                ex == null ? UiStrings.UnknownError : ex.Message);

            // A modal dialog and form close before the handle exists would throw
            // ObjectDisposedException before the message loop even starts.
            Action show = delegate
            {
                MessageBox.Show(this, message, Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
                Close();
            };
            if (IsHandleCreated)
                BeginInvoke(show);
            else
                Shown += delegate { show(); };
        }

        private void OnCoreInitialized(object sender, CoreWebView2InitializationCompletedEventArgs e)
        {
            Program.Log("OnCoreInitialized: success=" + e.IsSuccess);
            if (!e.IsSuccess)
            {
                ShowInitError(e.InitializationException);
                return;
            }

            var core = _webView.CoreWebView2;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            // Zoom helps accessibility (Ctrl +, Ctrl -, Ctrl + mouse wheel).
            core.Settings.IsZoomControlEnabled = true;

            core.NavigationStarting += OnNavigationStarting;
            core.NewWindowRequested += OnNewWindowRequested;
            core.NavigationCompleted += OnNavigationCompleted;
            core.WebMessageReceived += OnWebMessage;

            var baseDir = AppDomain.CurrentDomain.BaseDirectory;
            // DenyCors: the page must not reach files in the folder through CORS.
            core.SetVirtualHostNameToFolderMapping(
                VirtualHost, baseDir, CoreWebView2HostResourceAccessKind.DenyCors);
            Program.Log("OnCoreInitialized: navigate");
            core.Navigate("https://" + VirtualHost + "/index.html");
        }

        private void OnNavigationStarting(object sender, CoreWebView2NavigationStartingEventArgs e)
        {
            if (e.Uri == null) return;
            if (!e.Uri.StartsWith("https://" + VirtualHost + "/", StringComparison.OrdinalIgnoreCase))
                e.Cancel = true;
        }

        private void OnNewWindowRequested(object sender, CoreWebView2NewWindowRequestedEventArgs e)
        {
            e.Handled = true;
        }

        private void OnNavigationCompleted(object sender, CoreWebView2NavigationCompletedEventArgs e)
        {
            Program.Log("NavigationCompleted: success=" + e.IsSuccess + " status=" + e.WebErrorStatus);
            if (e.IsSuccess)
            {
                _loaded = true;
                FitToContent();
                return;
            }

            // A cancelled or failed secondary navigation (for example a blocked
            // external link) must not close the already loaded application.
            if (_loaded || e.WebErrorStatus == CoreWebView2WebErrorStatus.OperationCanceled) return;
            if (_initFailed) return;

            _initFailed = true;
            MessageBox.Show(
                UiStrings.LoadError(e.WebErrorStatus),
                Text,
                MessageBoxButtons.OK,
                MessageBoxIcon.Error);
            Close();
        }

        private void OnWebMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e)
        {
            try
            {
                var message = e.TryGetWebMessageAsString();
                if (message == "fit")
                {
                    FitToContent();
                    return;
                }

                // Reliable copying in WebView2: the Clipboard API may be refused
                // without a trusted user gesture, so the host writes to the clipboard.
                const string prefix = "copy:";
                if (message != null && message.StartsWith(prefix, StringComparison.Ordinal))
                {
                    bool ok = false;
                    try
                    {
                        Clipboard.SetText(message.Substring(prefix.Length));
                        ok = true;
                    }
                    catch { ok = false; }

                    try { _webView.CoreWebView2.PostWebMessageAsString(ok ? "copied" : "copy-failed"); }
                    catch { /* the window is already closing */ }
                }
            }
            catch { /* ignore */ }
        }

        private static int ScaleDpi(int px)
        {
            try
            {
                using (var g = Graphics.FromHwnd(IntPtr.Zero))
                    return (int)Math.Round(px * g.DpiX / 96f);
            }
            catch { return px; }
        }

        private async void FitToContent()
        {
            if (_webView == null || _webView.CoreWebView2 == null) return;
            if (WindowState != FormWindowState.Normal || _userResized) return;
            try
            {
                Program.Log("FitToContent: enter " + Width + "x" + Height + " client=" + ClientSize.Width + "x" + ClientSize.Height);
                var core = _webView.CoreWebView2;
                var wa = Screen.FromControl(this).WorkingArea;

                for (int i = 0; i < 8; i++)
                {
                    // scrollHeight/clientHeight and scrollWidth/clientWidth are CSS pixels,
                    // which match WinForms DIP sizes under PerMonitorV2.
                    var js = "(function(){var d=document.documentElement,b=document.body;" +
                             "var sh=Math.max(b.scrollHeight,b.offsetHeight,d.clientHeight,d.scrollHeight,d.offsetHeight);" +
                             "var sw=Math.max(b.scrollWidth,b.offsetWidth,d.clientWidth,d.scrollWidth,d.offsetWidth);" +
                             "return sh+','+d.clientHeight+','+sw+','+d.clientWidth;})()";
                    var result = await core.ExecuteScriptAsync(js);
                    var parts = result.Trim('"').Split(',');
                    if (parts.Length != 4) return;

                    int sh, ch, sw, cw;
                    if (!int.TryParse(parts[0].Trim(), out sh) || !int.TryParse(parts[1].Trim(), out ch) ||
                        !int.TryParse(parts[2].Trim(), out sw) || !int.TryParse(parts[3].Trim(), out cw)) return;

                    int chromeH = Height - ClientSize.Height;
                    int chromeW = Width - ClientSize.Width;

                    // Only grow the window: shrinking it from measurements of a hidden
                    // or not yet rendered WebView2 could collapse it.
                    int vOver = sh - ch;
                    int hOver = sw - cw;

                    bool changed = false;
                    if (vOver > 0)
                    {
                        int newH = Math.Min(Height + vOver + 8, wa.Height - 8);
                        if (newH > Height) { Height = newH; changed = true; }
                    }
                    if (hOver > 0)
                    {
                        int newW = Math.Min(Width + hOver + 8, wa.Width - 8);
                        if (newW > Width) { Width = newW; changed = true; }
                    }
                    if (!changed) break;

                    await System.Threading.Tasks.Task.Delay(45);
                }

                if (!_centered)
                {
                    _centered = true;
                    int x = wa.Left + Math.Max(0, (wa.Width - Width) / 2);
                    int y = wa.Top + Math.Max(0, (wa.Height - Height) / 2);
                    Location = new Point(x, y);
                }
                Program.Log("FitToContent: done " + Width + "x" + Height);
            }
            catch (Exception ex) { Program.Log("FitToContent failed: " + ex); }
        }
    }

    // Two-language (English/Russian) string table for the native shell.
    // It lives in Program.cs because the app is compiled from a fixed file list.
    internal static class UiStrings
    {
        private static bool UseRussian
        {
            get
            {
                return Thread.CurrentThread.CurrentUICulture.TwoLetterISOLanguageName
                    .Equals("ru", StringComparison.OrdinalIgnoreCase);
            }
        }

        private static string T(string en, string ru)
        {
            return UseRussian ? ru : en;
        }

        internal static string WindowTitle
        {
            get { return T("Pizza Dough Calculator", "Калькулятор теста для пиццы"); }
        }

        internal static string UnknownError
        {
            get { return T("unknown error", "неизвестная ошибка"); }
        }

        internal static string InitError(string details)
        {
            return T(
                "The WebView2 component could not be started.\r\n\r\n" +
                "Install the Microsoft Edge WebView2 Runtime (Evergreen) and try again.\r\n\r\n" +
                "Technical details: ",
                "Не удалось запустить компонент WebView2.\r\n\r\n" +
                "Установите среду выполнения Microsoft Edge WebView2 (Evergreen) и повторите попытку.\r\n\r\n" +
                "Технические подробности: ") + details;
        }

        internal static string LoadError(object errorStatus)
        {
            return T(
                "The application UI could not be loaded.\r\n\r\n" +
                "Make sure index.html is located next to the executable.\r\n\r\n" +
                "Error code: ",
                "Не удалось загрузить интерфейс приложения.\r\n\r\n" +
                "Убедитесь, что файл index.html находится рядом с исполняемым файлом.\r\n\r\n" +
                "Код ошибки: ") + errorStatus;
        }
    }
}
