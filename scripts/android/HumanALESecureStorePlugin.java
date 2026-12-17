package __APP_PACKAGE__;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Stores only encrypted app-scoped credentials; the AES key never leaves Android Keystore. */
@CapacitorPlugin(name = "HumanALESecureStore")
public class HumanALESecureStorePlugin extends Plugin {
    private static final String KEY_ALIAS = "humanale.bridge.credentials.v1";
    private static final String PREFS = "humanale_secure_store_v1";
    private static final String ALLOWED_KEY = "core.bridge.token";
    private static final String OPENCODE_KEY = "opencode.server.password";
    private static final int MAX_VALUE = 4096;

    @PluginMethod public void set(PluginCall call) {
        String key = call.getString("key", "");
        String value = call.getString("value", "");
        if ((!ALLOWED_KEY.equals(key) && !OPENCODE_KEY.equals(key)) || value.isEmpty() || value.length() > MAX_VALUE) {
            call.reject("Kunci atau nilai kredensial tidak valid.", "INVALID_INPUT");
            return;
        }
        try {
            byte[] iv;
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, secretKey());
            iv = cipher.getIV();
            byte[] encrypted = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
            byte[] packed = ByteBuffer.allocate(1 + iv.length + encrypted.length).put((byte) 1).put(iv).put(encrypted).array();
            boolean saved = getContext().getSharedPreferences(PREFS, 0).edit()
                .putString(key, Base64.encodeToString(packed, Base64.NO_WRAP)).commit();
            if (!saved) throw new IllegalStateException("Credential storage failed.");
            JSObject result = new JSObject(); result.put("stored", true); call.resolve(result);
        } catch (Exception error) {
            call.reject("Kredensial tidak dapat disimpan secara aman.", "SECURE_STORE_ERROR");
        }
    }

    @PluginMethod public void get(PluginCall call) {
        String key = call.getString("key", "");
        if (!ALLOWED_KEY.equals(key) && !OPENCODE_KEY.equals(key)) { call.reject("Kunci kredensial tidak valid.", "INVALID_INPUT"); return; }
        String encoded = getContext().getSharedPreferences(PREFS, 0).getString(key, null);
        JSObject result = new JSObject();
        if (encoded == null) { result.put("found", false); call.resolve(result); return; }
        try {
            byte[] packed = Base64.decode(encoded, Base64.NO_WRAP);
            if (packed.length < 30 || packed[0] != 1) throw new IllegalArgumentException("Invalid credential envelope.");
            byte[] iv = new byte[12];
            System.arraycopy(packed, 1, iv, 0, iv.length);
            byte[] encrypted = new byte[packed.length - 13];
            System.arraycopy(packed, 13, encrypted, 0, encrypted.length);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, secretKey(), new GCMParameterSpec(128, iv));
            String value = new String(cipher.doFinal(encrypted), StandardCharsets.UTF_8);
            result.put("found", true); result.put("value", value); call.resolve(result);
        } catch (Exception error) {
            call.reject("Kredensial tidak dapat dibaca atau sudah tidak valid.", "SECURE_STORE_ERROR");
        }
    }

    @PluginMethod public void remove(PluginCall call) {
        String key = call.getString("key", "");
        if (!ALLOWED_KEY.equals(key)) { call.reject("Kunci kredensial tidak valid.", "INVALID_INPUT"); return; }
        boolean removed = getContext().getSharedPreferences(PREFS, 0).edit().remove(key).commit();
        JSObject result = new JSObject(); result.put("removed", removed); call.resolve(result);
    }

    private SecretKey secretKey() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        java.security.Key existing = store.getKey(KEY_ALIAS, null);
        if (existing instanceof SecretKey) return (SecretKey) existing;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setRandomizedEncryptionRequired(true)
            .build());
        return generator.generateKey();
    }
}
