$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)

try {
  $request = [Console]::In.ReadToEnd() | ConvertFrom-Json
  Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

public static class HumanALEDesktopNative {
  [StructLayout(LayoutKind.Sequential)]
  private struct MouseInput {
    public int dx, dy;
    public uint mouseData, flags, time;
    public UIntPtr extra;
  }
  [StructLayout(LayoutKind.Sequential)]
  private struct KeyboardInput {
    public ushort virtualKey, scan;
    public uint flags, time;
    public UIntPtr extra;
  }
  [StructLayout(LayoutKind.Explicit)]
  private struct InputUnion {
    [FieldOffset(0)] public MouseInput mouse;
    [FieldOffset(0)] public KeyboardInput keyboard;
  }
  [StructLayout(LayoutKind.Sequential)]
  private struct Input {
    public uint type;
    public InputUnion data;
  }
  [DllImport("user32.dll", SetLastError=true)]
  private static extern uint SendInput(uint count, Input[] inputs, int size);
  [DllImport("user32.dll", SetLastError=true)]
  public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")]
  public static extern void mouse_event(uint flags, uint dx, uint dy, uint data, UIntPtr extra);
  [DllImport("user32.dll")]
  public static extern bool SetForegroundWindow(IntPtr window);
  [DllImport("user32.dll")]
  public static extern bool ShowWindowAsync(IntPtr window, int command);
  [DllImport("user32.dll")]
  public static extern bool SetProcessDPIAware();

  public static void Key(ushort key, bool up) {
    Input item = new Input();
    item.type = 1;
    item.data.keyboard.virtualKey = key;
    item.data.keyboard.flags = up ? 2u : 0u;
    Send(item);
  }
  public static void Text(string text) {
    for (int i = 0; i < text.Length;) {
      int count = char.IsHighSurrogate(text[i]) && i + 1 < text.Length && char.IsLowSurrogate(text[i + 1]) ? 2 : 1;
      Input[] items = new Input[count * 2];
      for (int j = 0; j < count; j++) {
        items[j * 2].type = 1;
        items[j * 2].data.keyboard.scan = text[i + j];
        items[j * 2].data.keyboard.flags = 4u;
        items[j * 2 + 1] = items[j * 2];
        items[j * 2 + 1].data.keyboard.flags = 6u;
      }
      if (SendInput((uint)items.Length, items, Marshal.SizeOf(typeof(Input))) != items.Length)
        throw new InvalidOperationException("Windows menolak sebagian input desktop.");
      i += count;
      System.Threading.Thread.Sleep(count == 2 ? 100 : 10);
    }
  }
  private static void Send(Input item) {
    if (SendInput(1, new Input[] {item}, Marshal.SizeOf(typeof(Input))) != 1)
      throw new InvalidOperationException("Windows menolak input desktop.");
  }
}
'@
  [HumanALEDesktopNative]::SetProcessDPIAware() | Out-Null
  Add-Type -AssemblyName System.Windows.Forms
  Add-Type -AssemblyName System.Drawing
  $bounds = [System.Windows.Forms.SystemInformation]::VirtualScreen
  function BoundsObject($rect) {
    return @{ x=$rect.X; y=$rect.Y; width=$rect.Width; height=$rect.Height }
  }
  function KeyCode([string]$key) {
    $codes = @{
      ENTER=13; TAB=9; ESC=27; SPACE=32; BACKSPACE=8; DELETE=46;
      HOME=36; END=35; PAGEUP=33; PAGEDOWN=34; UP=38; DOWN=40; LEFT=37; RIGHT=39;
      CTRL=17; ALT=18; SHIFT=16; WIN=91
    }
    if ($codes.ContainsKey($key)) { return [uint16]$codes[$key] }
    if ($key -match '^F([1-9]|1[0-2])$') { return [uint16](111 + [int]$Matches[1]) }
    if ($key -match '^[A-Z0-9]$') { return [uint16][char]$key }
    throw 'Tombol tidak dikenal.'
  }

  $result = switch ([string]$request.action) {
    'desktop_info' {
      $screens = @([System.Windows.Forms.Screen]::AllScreens | ForEach-Object {
        @{ name=$_.DeviceName; primary=$_.Primary; bounds=(BoundsObject $_.Bounds) }
      })
      @{ screenBounds=(BoundsObject $bounds); screens=$screens }
    }
    'desktop_windows' {
      $windows = @(Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle } |
        Select-Object -First 100 | ForEach-Object {
          @{ processId=$_.Id; title=$_.MainWindowTitle }
        })
      @{ windows=$windows }
    }
    'desktop_screenshot' {
      if ($bounds.Width -le 0 -or $bounds.Height -le 0 -or
        ([double]$bounds.Width * $bounds.Height) -gt 50000000) { throw 'Ukuran desktop tidak didukung.' }
      $source = New-Object System.Drawing.Bitmap($bounds.Width, $bounds.Height)
      $capture = [System.Drawing.Graphics]::FromImage($source)
      $small = $null
      $graphics = $null
      $stream = $null
      $encoderParams = $null
      try {
        $capture.CopyFromScreen($bounds.X, $bounds.Y, 0, 0, $source.Size)
        $scale = [Math]::Min(1.0, [Math]::Min(1280.0 / $bounds.Width, 1280.0 / $bounds.Height))
        $width = [Math]::Max(1, [int][Math]::Round($bounds.Width * $scale))
        $height = [Math]::Max(1, [int][Math]::Round($bounds.Height * $scale))
        $small = New-Object System.Drawing.Bitmap($width, $height)
        $graphics = [System.Drawing.Graphics]::FromImage($small)
        $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBilinear
        $graphics.DrawImage($source, 0, 0, $width, $height)
        $stream = New-Object System.IO.MemoryStream
        $codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() |
          Where-Object { $_.MimeType -eq 'image/jpeg' } | Select-Object -First 1
        $encoderParams = New-Object System.Drawing.Imaging.EncoderParameters(1)
        $encoderParams.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter(
          [System.Drawing.Imaging.Encoder]::Quality, [long]65)
        $small.Save($stream, $codec, $encoderParams)
        @{ mimeType='image/jpeg'; data=[Convert]::ToBase64String($stream.ToArray());
          width=$width; height=$height; screenBounds=(BoundsObject $bounds) }
      } finally {
        if ($encoderParams) { $encoderParams.Dispose() }
        if ($stream) { $stream.Dispose() }
        if ($graphics) { $graphics.Dispose() }
        if ($small) { $small.Dispose() }
        $capture.Dispose()
        $source.Dispose()
      }
    }
    'desktop_focus' {
      $process = Get-Process -Id ([int]$request.args.processId) -ErrorAction Stop
      if (!$process.MainWindowHandle -or $process.MainWindowTitle -cne [string]$request.args.title) {
        throw 'Jendela berubah atau tidak ditemukan. Perbarui daftar jendela.'
      }
      [HumanALEDesktopNative]::ShowWindowAsync($process.MainWindowHandle, 9) | Out-Null
      $focused = [HumanALEDesktopNative]::SetForegroundWindow($process.MainWindowHandle)
      if (!$focused) { throw 'Windows menolak perubahan fokus. Pilih jendela secara manual.' }
      @{ focused=$true; processId=$process.Id; title=$process.MainWindowTitle }
    }
    'desktop_click' {
      $x = [int]$request.args.x
      $y = [int]$request.args.y
      $point = New-Object System.Drawing.Point($x, $y)
      $onScreen = @([System.Windows.Forms.Screen]::AllScreens | Where-Object { $_.Bounds.Contains($point) }).Count -gt 0
      if (!$onScreen) { throw 'Koordinat berada di luar monitor.' }
      $flags = switch ([string]$request.args.button) {
        'left' { @(2,4) }
        'right' { @(8,16) }
        'middle' { @(32,64) }
        default { throw 'Tombol mouse tidak dikenal.' }
      }
      $count = [int]$request.args.count
      if ($count -notin @(1,2)) { throw 'Jumlah klik tidak valid.' }
      if (![HumanALEDesktopNative]::SetCursorPos($x, $y)) { throw 'Posisi mouse tidak dapat diubah.' }
      for ($i=0; $i -lt $count; $i++) {
        [HumanALEDesktopNative]::mouse_event([uint32]$flags[0], 0, 0, 0, [UIntPtr]::Zero)
        [HumanALEDesktopNative]::mouse_event([uint32]$flags[1], 0, 0, 0, [UIntPtr]::Zero)
        if ($i -eq 0 -and $count -eq 2) { Start-Sleep -Milliseconds 80 }
      }
      @{ clicked=$true; x=$x; y=$y }
    }
    'desktop_type' {
      $text = [string]$request.args.text
      if (!$text.Length -or $text.Length -gt 2000 -or $text -match '[\x00-\x1f\x7f]') {
        throw 'Teks tidak valid.'
      }
      [HumanALEDesktopNative]::Text($text)
      @{ typed=$text.Length }
    }
    'desktop_key' {
      $held = @()
      try {
        foreach ($modifier in @($request.args.modifiers)) {
          $code = KeyCode ([string]$modifier)
          [HumanALEDesktopNative]::Key($code, $false)
          $held += $code
        }
        $keyCode = KeyCode ([string]$request.args.key)
        [HumanALEDesktopNative]::Key($keyCode, $false)
        [HumanALEDesktopNative]::Key($keyCode, $true)
      } finally {
        [array]::Reverse($held)
        foreach ($code in $held) { [HumanALEDesktopNative]::Key($code, $true) }
      }
      @{ pressed=$true }
    }
    default { throw 'Aksi desktop tidak dikenal.' }
  }
  $response = @{ ok=$true; result=$result } | ConvertTo-Json -Compress -Depth 8
  [Console]::Out.Write($response)
} catch {
  $response = @{ ok=$false; error=$_.Exception.Message } | ConvertTo-Json -Compress -Depth 4
  [Console]::Out.Write($response)
  exit 1
}
