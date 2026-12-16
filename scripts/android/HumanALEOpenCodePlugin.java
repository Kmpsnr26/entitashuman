package __APP_PACKAGE__;

import android.os.Handler;
import android.os.Looper;
import android.util.Base64;\nimport android.content.Intent;\nimport android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Narrow native HTTP bridge to an OpenCode server on this Android device only. */
@CapacitorPlugin(name = "HumanALEOpenCode")
public class HumanALEOpenCodePlugin extends Plugin {
    private static final int MAX_BODY = 1024 * 1024;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());

    @PluginMethod public void request(PluginCall call) {
        String base = call.getString("baseUrl", "http://127.0.0.1:4096");
        String path = call.getString("path", "");
        String method = call.getString("method", "GET").toUpperCase();
        String password = call.getString("password", "");
        String body = call.getString("body", "");
        if (!validBase(base) || !validPath(path) ||
            !("GET".equals(method) || "POST".equals(method) || "PATCH".equals(method) || "DELETE".equals(method)) ||
            password.length() > 4096 || body.length() > MAX_BODY) {
            call.reject("Alamat, rute, atau permintaan OpenCode tidak valid.", "INVALID_REQUEST");
            return;
        }
        worker.execute(() -> {
            HttpURLConnection connection = null;
            try {
                URL url = new URL(base + path);
                connection = (HttpURLConnection) url.openConnection();
                connection.setRequestMethod(method);
                connection.setConnectTimeout(3500);
                connection.setReadTimeout(90000);
                connection.setInstanceFollowRedirects(false);
                connection.setRequestProperty("Accept", "application/json");
                connection.setRequestProperty("User-Agent", "HumanALE-Android");
                if (!password.isEmpty()) {
                    String auth = Base64.encodeToString(("opencode:" + password).getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP);
                    connection.setRequestProperty("Authorization", "Basic " + auth);
                }
                if (!body.isEmpty()) {
                    connection.setDoOutput(true);
                    connection.setRequestProperty("Content-Type", "application/json");
                    byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                    try (OutputStream output = connection.getOutputStream()) { output.write(bytes); }
                }
                int status = connection.getResponseCode();
                InputStream stream = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
                String response = stream == null ? "" : readBounded(stream);
                JSObject result = new JSObject();
                result.put("status", status);
                result.put("body", response);
                result.put("ok", status >= 200 && status < 300);
                main.post(() -> call.resolve(result));
            } catch (Exception error) {
                JSObject result = new JSObject();
                result.put("status", 0);
                result.put("ok", false);
                result.put("error", "Tidak dapat menjangkau OpenCode di perangkat ini. Pastikan opencode serve aktif di Termux.");
                main.post(() -> call.resolve(result));
            } finally {
                if (connection != null) connection.disconnect();
            }
        });
    }

    @PluginMethod public void openExternal(PluginCall call) {
        String target = call.getString("url", "");
        try {
            URL url = new URL(target);
            if (!"https".equals(url.getProtocol()) || url.getHost() == null || target.length() > 2048) {
                call.reject("Tautan login harus menggunakan HTTPS.", "INVALID_URL");
                return;
            }
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(target));
            getActivity().startActivity(intent);
            JSObject result = new JSObject(); result.put("opened", true); call.resolve(result);
        } catch (Exception error) {
            call.reject("Browser tidak dapat membuka halaman login.", "OPEN_URL_FAILED");
        }
    }

    private boolean validBase(String value) {
        try {
            URL url = new URL(value);
            return "http".equals(url.getProtocol()) &&
                ("127.0.0.1".equals(url.getHost()) || "localhost".equals(url.getHost())) &&
                url.getPort() >= 1024 && url.getPort() <= 65535 &&
                url.getUserInfo() == null && url.getQuery() == null && url.getRef() == null &&
                (url.getPath() == null || url.getPath().isEmpty() || "/".equals(url.getPath()));
        } catch (Exception error) { return false; }
    }

    private boolean validPath(String path) {
        if (path.length() > 512 || path.contains("..") || path.contains("\\") || path.contains("#")) return false;
        return path.matches("/api/(info|provider(?:/[A-Za-z0-9._-]+)?|model|session(?:/[A-Za-z0-9_-]+(?:/(?:prompt|message|model|agent))?)?|experimental/session/[A-Za-z0-9_-]+/wait|agent|integration(?:/[A-Za-z0-9._-]+(?:/connect/(?:oauth(?:/[A-Za-z0-9._-]+)?|key|external))?)?)");
    }

    private String readBounded(InputStream stream) throws Exception {
        try (InputStream input = stream; ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192]; int count;
            while ((count = input.read(buffer)) != -1) {
                if (output.size() + count > MAX_BODY) throw new IllegalStateException("OpenCode response too large");
                output.write(buffer, 0, count);
            }
            return output.toString("UTF-8");
        }
    }

    @Override protected void handleOnDestroy() {
        worker.shutdownNow();
        super.handleOnDestroy();
    }
}
