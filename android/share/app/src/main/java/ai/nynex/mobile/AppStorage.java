package ai.nynex.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.KeyStore;
import java.security.SecureRandom;
import java.util.Iterator;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Local-first, versioned storage. API keys never enter the JSON state. */
public final class AppStorage {
    private static final String PREFS = "nynex_local_state";
    private static final String STATE = "state_v1";
    private static final String KEY_ALIAS = "nynex_api_keys_v1";
    private final SharedPreferences prefs;
    private JSONObject state;
    private boolean damaged;
    public boolean hasLoadError() { return damaged; }

    public AppStorage(Context context) {
        prefs = context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        state = loadState();
    }

    // 暫存對話只讀取選定的授權，不載入歷史資料或觸發舊版對話復原。
    private AppStorage(SharedPreferences preferences){prefs=preferences;}
    static String temporaryKey(Context context,String provider,String model){
        AppStorage vault=new AppStorage(context.getSharedPreferences(PREFS,Context.MODE_PRIVATE));
        return "nvidia".equals(provider)?vault.modelSecret(provider,model):vault.providerSecret(provider);
    }

    private JSONObject loadState() {
        String raw = prefs.getString(STATE, null);
        try {
            JSONObject parsed = raw == null ? new JSONObject() : new JSONObject(raw);
            // 升級時遇到異常資料先保留原文，避免初始化流程將舊角色覆蓋成空陣列。
            for(String key:new String[]{"roles","conversations","roleConversations","roleMemories","providers","workspaces"})
                if(parsed.has(key) && parsed.optJSONArray(key)==null) throw new JSONException("資料格式異常");
            if(parsed.has("settings") && parsed.optJSONObject("settings")==null) throw new JSONException("設定格式異常");
            ensureSchema(parsed);
            boolean recovered=false;
            for(String key:new String[]{"conversations","roleConversations"}){
                JSONArray chats=parsed.optJSONArray(key);
                if(chats!=null)for(int i=0;i<chats.length();i++)recovered|=restoreRedo(chats.optJSONObject(i));
            }
            if(recovered)save(parsed);
            return parsed;
        } catch (Exception ignored) {
            damaged=true;
            JSONObject fresh = new JSONObject();
            ensureSchema(fresh);
            return fresh;
        }
    }

    static boolean restoreRedo(JSONObject chat)throws JSONException{
        JSONArray messages=chat==null?null:chat.optJSONArray("messages");
        if(messages==null || messages.length()<2)return false;
        int last=messages.length()-1;
        JSONObject reply=messages.optJSONObject(last);
        JSONArray backup=reply==null?null:reply.optJSONArray("pendingRedo");
        if(backup==null || backup.length()!=2 || backup.optJSONObject(0)==null || backup.optJSONObject(1)==null)return false;
        messages.put(last-1,backup.getJSONObject(0));
        messages.put(last,backup.getJSONObject(1));
        return true;
    }

    private void ensureSchema(JSONObject root) {
        try {
            root.put("schemaVersion", 1);
            if (!root.has("settings")) {
                JSONObject settings = new JSONObject();
                settings.put("theme", "system");
                settings.put("accentColor", "#AF485B");
                settings.put("fontScale", 1.0);
                settings.put("defaultProvider", "nvidia");
                settings.put("defaultModel", "google/gemma-3-12b-it");
                settings.put("currentWorkspaceId", "ws-default");
                root.put("settings", settings);
            }
            putArrayIfMissing(root, "workspaces");
            putArrayIfMissing(root, "conversations");
            putArrayIfMissing(root, "roles");
            putArrayIfMissing(root, "roleConversations");
            putArrayIfMissing(root, "roleMemories");
            putArrayIfMissing(root, "providers");
            if (!root.has("usage")) root.put("usage", new JSONObject().put("requestCount", 0).put("inputChars", 0).put("outputChars", 0));
            if (root.getJSONArray("workspaces").length() == 0) {
                root.getJSONArray("workspaces").put(new JSONObject()
                        .put("id", "ws-default")
                        .put("name", "預設工作區")
                        .put("description", "個人日常對話與探索")
                        .put("createdAt", System.currentTimeMillis())
                        .put("updatedAt", System.currentTimeMillis()));
            }
            if (!root.optBoolean("providerListEdited") && root.getJSONArray("providers").length() == 0) addDefaultProviders(root.getJSONArray("providers"));
            // 只有首次安裝需要立即建立預設值。
            if(!damaged && !prefs.contains(STATE)) save(root);
        } catch (JSONException ignored) {
            // The in-memory object is still usable; the next save will retry.
        }
    }

    private void putArrayIfMissing(JSONObject root, String key) throws JSONException {
        if (!root.has(key) || !(root.get(key) instanceof JSONArray)) root.put(key, new JSONArray());
    }

    private void addDefaultProviders(JSONArray providers) throws JSONException {
        addProvider(providers, "groq_free", "Groq 免費方案", "https://api.groq.com/openai/v1", "openai/gpt-oss-20b");
        addProvider(providers, "gemini", "Google Gemini", "https://generativelanguage.googleapis.com/v1beta/openai", "gemini-2.0-flash");
        addProvider(providers, "openrouter_free", "OpenRouter 免費模型", "https://openrouter.ai/api/v1", "openai/gpt-oss-20b:free");
        addProvider(providers, "mistral", "Mistral AI", "https://api.mistral.ai/v1", "mistral-small-latest");
        addProvider(providers, "cohere", "Cohere", "https://api.cohere.com/compatibility/v1", "command-r");
        addProvider(providers, "huggingface", "Hugging Face Inference", "https://router.huggingface.co/v1", "openai/gpt-oss-20b");
        addProvider(providers, "cerebras", "Cerebras Inference", "https://api.cerebras.ai/v1", "llama-3.3-70b");
        addProvider(providers, "nvidia", "NVIDIA Build", "https://integrate.api.nvidia.com/v1", "google/gemma-3-12b-it");
        addProvider(providers, "chatanywhere", "ChatAnywhere", "https://api.chatanywhere.tech/v1", "gpt-4o-mini");
        addProvider(providers, "custom", "自訂 OpenAI 相容服務", "", "");
    }

    private void addProvider(JSONArray providers, String id, String name, String baseUrl, String model) throws JSONException {
        providers.put(new JSONObject().put("id", id).put("name", name).put("enabled", false).put("baseUrl", baseUrl).put("defaultModel", model));
    }

    public String snapshot() { return prefs.getString(STATE,"{}"); }

    public synchronized JSONObject getState() { return state; }

    public synchronized void save() { save(state); }

    public synchronized void save(JSONObject next) {
        if(damaged) return;
        state = next;
        prefs.edit().putString(STATE, state.toString()).apply();
    }

    public synchronized JSONObject provider(String id) {
        try {
            JSONArray arr = state.getJSONArray("providers");
            for (int i = 0; i < arr.length(); i++) if (id.equals(arr.getJSONObject(i).optString("id"))) return arr.getJSONObject(i);
        } catch (JSONException ignored) {}
        return null;
    }

    public synchronized void saveProvider(JSONObject provider) {
        try {
            JSONArray arr = state.getJSONArray("providers");
            String id = provider.optString("id");
            for (int i = 0; i < arr.length(); i++) {
                if (id.equals(arr.getJSONObject(i).optString("id"))) { arr.put(i, provider); save(); return; }
            }
            arr.put(provider);
            save();
        } catch (JSONException ignored) {}
    }

    synchronized JSONArray missingProviders(){
        JSONArray templates=new JSONArray(),missing=new JSONArray();
        try{
            addDefaultProviders(templates);
            for(int i=0;i<templates.length();i++){
                JSONObject item=templates.getJSONObject(i);
                if(provider(item.getString("id"))==null)missing.put(item);
            }
        }catch(JSONException ignored){}
        return missing;
    }

    // 清單與所有關聯金鑰使用同一筆偏好設定寫入。清空清單後仍可個別加回服務。
    public synchronized boolean deleteProvider(String id) {
        if(damaged || id==null || id.isEmpty() || provider(id)==null)return false;
        try {
            JSONArray arr=state.getJSONArray("providers");
            for(int i=arr.length()-1;i>=0;i--)
                if(id.equals(arr.getJSONObject(i).optString("id")))arr.remove(i);
            state.put("providerListEdited",true);
            if(id.equals(settings().optString("defaultProvider")))
                settings().put("defaultProvider","").put("defaultModel","");
            JSONArray roles=state.getJSONArray("roles");
            for(int i=0;i<roles.length();i++){
                JSONObject role=roles.optJSONObject(i);
                if(role!=null && id.equals(role.optString("preferredProvider"))){
                    role.remove("preferredProvider");role.remove("preferredModel");
                }
            }
            SharedPreferences.Editor edit=prefs.edit().putString(STATE,state.toString());
            for(String prefix:new String[]{"plain_secret_provider_","secret_provider_"}){
                String alias=prefix+safe(id);
                edit.remove(alias);
                if("nvidia".equals(id))for(String key:prefs.getAll().keySet())
                    if(key.startsWith(alias+"_model_"))edit.remove(key);
            }
            edit.apply();
            return true;
        }catch(JSONException invalid){return false;}
    }

    public String providerSecret(String providerId) { return readSecret("provider_" + safe(providerId)); }
    public void saveProviderSecret(String providerId, String value) { saveSecret("provider_" + safe(providerId), value); }
    public void removeProviderSecret(String providerId) { removeSecret("provider_" + safe(providerId)); }
    public String modelSecret(String providerId, String model) {
        // 共用金鑰只保留一份，清除或更換時不殘留在模型欄位。
        if ("nvidia".equals(providerId)) {
            String pool = providerSecret(providerId);
            if (!pool.isEmpty()) return pool;
        }
        return dedicatedSecret(providerId, model);
    }
    public String dedicatedSecret(String providerId, String model) {
        String currentAlias = modelSecretAlias(providerId, model);
        String current = readSecret(currentAlias);
        if (!current.isEmpty()) return current;
        String legacy = readSecret(legacyModelSecretAlias(providerId, model));
        if (!legacy.isEmpty()) saveSecret(currentAlias, legacy);
        if (!legacy.isEmpty()) return legacy;
        return "";
    }
    public void saveModelSecret(String providerId, String model, String value) {
        saveSecret(modelSecretAlias(providerId, model), value);
        removeSecret(legacyModelSecretAlias(providerId, model));
    }
    public void removeModelSecret(String providerId, String model) {
        removeSecret(modelSecretAlias(providerId, model));
        removeSecret(legacyModelSecretAlias(providerId, model));
    }
    public boolean hasProviderSecret(String providerId) { return !providerSecret(providerId).isEmpty(); }
    public boolean hasModelSecret(String providerId, String model) { return !modelSecret(providerId, model).isEmpty(); }

    private String safe(String value) { return value == null ? "empty" : value.replaceAll("[^A-Za-z0-9]+", "_"); }

    private String modelSecretAlias(String providerId, String model) {
        return "provider_" + safe(providerId) + "_model_v2_" + modelDigest(model);
    }

    private String legacyModelSecretAlias(String providerId, String model) {
        return "provider_" + safe(providerId) + "_model_" + safe(model);
    }

    private String modelDigest(String model) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest((model == null ? "" : model).getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder(digest.length * 2);
            for (byte value : digest) hex.append(String.format(java.util.Locale.ROOT, "%02x", value & 0xff));
            return hex.toString();
        } catch (Exception ignored) {
            return safe(model);
        }
    }

    @android.annotation.SuppressLint("ApplySharedPref")
    private void removeSecret(String alias) {
        prefs.edit().remove("plain_secret_" + alias).remove("secret_" + alias).commit();
    }

    @android.annotation.SuppressLint("ApplySharedPref")
    private void saveSecret(String alias, String value) {
        if (value == null || value.trim().isEmpty()) {
            removeSecret(alias);
            return;
        }
        prefs.edit().putString("plain_secret_" + alias, value.trim()).remove("secret_" + alias).commit();
    }

    private String readSecret(String alias) {
        String plain = prefs.getString("plain_secret_" + alias, "");
        if (!plain.isEmpty()) return plain;
        String legacy = prefs.getString("secret_" + alias, "");
        if (legacy.isEmpty()) return "";
        try {
            byte[] bytes = Base64.decode(legacy, Base64.NO_WRAP);
            if (bytes != null && bytes.length > 12) {
                byte[] iv = new byte[12];
                byte[] encrypted = new byte[bytes.length - 12];
                System.arraycopy(bytes, 0, iv, 0, 12);
                System.arraycopy(bytes, 12, encrypted, 0, encrypted.length);
                KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
                ks.load(null);
                if (ks.containsAlias(KEY_ALIAS)) {
                    SecretKey key = ((KeyStore.SecretKeyEntry) ks.getEntry(KEY_ALIAS, null)).getSecretKey();
                    Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                    cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, iv));
                    String decrypted = new String(cipher.doFinal(encrypted), StandardCharsets.UTF_8);
                    if (!decrypted.isEmpty()) {
                        prefs.edit().putString("plain_secret_" + alias, decrypted).remove("secret_" + alias).apply();
                        return decrypted;
                    }
                }
            }
        } catch (Throwable ignored) {
            // Keep app completely crash-free if Keystore is absent or broken
        }
        // If it wasn't valid encrypted bytes, return raw legacy string
        return legacy;
    }

    public synchronized void incrementUsage(int inputChars, int outputChars) {
        try {
            JSONObject usage = state.getJSONObject("usage");
            usage.put("requestCount", usage.optInt("requestCount") + 1);
            usage.put("inputChars", usage.optInt("inputChars") + Math.max(0, inputChars));
            usage.put("outputChars", usage.optInt("outputChars") + Math.max(0, outputChars));
            save();
        } catch (JSONException ignored) {}
    }

    public synchronized JSONObject settings() { return state.optJSONObject("settings"); }
    public synchronized void setSetting(String key, Object value) { try { state.getJSONObject("settings").put(key, value); save(); } catch (JSONException ignored) {} }

    public static String id(String prefix) { return prefix + "-" + System.currentTimeMillis() + "-" + Integer.toHexString(new SecureRandom().nextInt()); }
}
