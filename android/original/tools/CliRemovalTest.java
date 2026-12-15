package ai.nynex.mobile;

import org.json.JSONArray;
import org.json.JSONObject;

// 執行：javac 先編譯 tools/shim 與 CliRemoval.java，再執行本類別（見 run-cli-removal-test.ps1）。
public class CliRemovalTest {
    static void check(boolean ok, String what) { if (!ok) throw new AssertionError(what); }

    public static void main(String[] args) throws Exception {
        JSONObject settings = new JSONObject()
            .put("defaultProvider", "nynex-native").put("defaultModel", "OpenCode/opencode/x-free")
            .put("theme", "dark")
            .put("cap:reason:12:nynex-native:OpenCode:nynex-cli://local:hidden", true)
            .put("reason:12:nynex-native:OpenCode", "high")
            .put("cap:reason:6:nvidia:m:https://x:hidden", true)
            .put("reason:6:nvidia:m", "low")
            .put("cliCatalogs", "{}").put("login:OpenCode", true);
        JSONArray providers = new JSONArray()
            .put(new JSONObject().put("id", "nvidia").put("baseUrl", "https://x"))
            .put(new JSONObject().put("id", "nynex-native").put("baseUrl", "nynex-cli://local").put("apiKey", "native-cli"));
        JSONArray roles = new JSONArray()
            .put(new JSONObject().put("id", "r1").put("preferredProvider", "nynex-native").put("preferredModel", "Copilot").put("name", "A"))
            .put(new JSONObject().put("id", "r2").put("preferredProvider", "nvidia").put("preferredModel", "m"));
        JSONObject state = new JSONObject().put("settings", settings).put("providers", providers).put("roles", roles);

        check(CliRemoval.migrate(state) == CliRemoval.CLEARED, "first run cleared");
        String after = state.toString();
        check(!after.contains("nynex-native") && !after.contains("nynex-cli") && !after.contains("native-cli")
            && !after.contains("cliCatalogs") && !after.contains("login:"), "no CLI remnants: " + after);
        check(providers.length() == 1 && "nvidia".equals(providers.optJSONObject(0).optString("id")), "other provider kept");
        check("".equals(settings.optString("defaultProvider")) && "".equals(settings.optString("defaultModel")), "default cleared");
        check("dark".equals(settings.optString("theme")) && settings.optBoolean("cap:reason:6:nvidia:m:https://x:hidden")
            && "low".equals(settings.optString("reason:6:nvidia:m")), "other settings kept");
        check(!roles.optJSONObject(0).has("preferredProvider") && !roles.optJSONObject(0).has("preferredModel")
            && "A".equals(roles.optJSONObject(0).optString("name")), "role 1 cleared");
        check("nvidia".equals(roles.optJSONObject(1).optString("preferredProvider")), "role 2 kept");
        check(CliRemoval.migrate(state) == CliRemoval.NONE && after.equals(state.toString()), "idempotent");
        System.out.println("CliRemovalTest OK");
    }
}
