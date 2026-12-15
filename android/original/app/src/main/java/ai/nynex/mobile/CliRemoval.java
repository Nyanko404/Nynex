package ai.nynex.mobile;

import org.json.JSONArray;
import org.json.JSONObject;
import java.io.File;
import java.io.IOException;
import java.nio.file.FileVisitResult;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.SimpleFileVisitor;
import java.nio.file.attribute.BasicFileAttributes;
import java.util.ArrayList;
import java.util.List;

// 升級時一次性移除舊版（v1.1.x）內建的「手機 CLI」殘留；純函式部分可在 JVM 測試。
final class CliRemoval {
    static final String ID = "nynex-native";
    static final String BASE = "nynex-cli://local";
    static final String KEY = "native-cli";
    static final String FLAG = "cliRemoved";
    static final String CHANNEL = "nynex_device_login";
    static final int NOTE_ID = 4472;
    static final String[] DIRS = {"codex-cli", "opencode-cli"};

    static final int NONE = 0, CHANGED = 1, CLEARED = 2;

    private CliRemoval() {}

    private static boolean isCliKey(String key) {
        return key.contains(":" + ID + ":")
            || key.startsWith("cliCatalog")
            || key.equals("login:OpenCode") || key.equals("login:GitHub Copilot") || key.equals("login:Codex");
    }

    // 回傳 NONE（已遷移過）、CHANGED（已改動需儲存）、CLEARED（預設或角色模型被清除，需提示重選）。
    static int migrate(JSONObject state) {
        try {
            if (state == null) return NONE;
            JSONObject settings = state.optJSONObject("settings");
            if (settings == null || settings.optBoolean(FLAG)) return NONE;
            boolean cleared = false;
            JSONArray providers = state.optJSONArray("providers");
            if (providers != null) {
                for (int i = providers.length() - 1; i >= 0; i--) {
                    JSONObject p = providers.optJSONObject(i);
                    if (p != null && (ID.equals(p.optString("id")) || BASE.equals(p.optString("baseUrl")) || KEY.equals(p.optString("apiKey"))))
                        providers.remove(i);
                }
            }
            if (ID.equals(settings.optString("defaultProvider"))) {
                settings.put("defaultProvider", "").put("defaultModel", "");
                cleared = true;
            }
            JSONArray roles = state.optJSONArray("roles");
            if (roles != null) for (int i = 0; i < roles.length(); i++) {
                JSONObject role = roles.optJSONObject(i);
                if (role != null && ID.equals(role.optString("preferredProvider"))) {
                    role.remove("preferredProvider");
                    role.remove("preferredModel");
                    cleared = true;
                }
            }
            List<String> drop = new ArrayList<>();
            java.util.Iterator<String> it = settings.keys();
            while (it.hasNext()) { String k = it.next(); if (isCliKey(k)) drop.add(k); }
            for (String k : drop) settings.remove(k);
            settings.put(FLAG, true);
            return cleared ? CLEARED : CHANGED;
        } catch (Exception e) {
            return NONE;
        }
    }

    // 遞迴刪除，符號連結只刪連結本身、不跟隨。
    static void deleteTree(File root) {
        try {
            Path path = root.toPath();
            if (!Files.exists(path, LinkOption.NOFOLLOW_LINKS)) return;
            Files.walkFileTree(path, new SimpleFileVisitor<Path>() {
                @Override public FileVisitResult visitFile(Path f, BasicFileAttributes a) throws IOException {
                    try { Files.delete(f); } catch (IOException ignored) {}
                    return FileVisitResult.CONTINUE;
                }
                @Override public FileVisitResult visitFileFailed(Path f, IOException e) { return FileVisitResult.CONTINUE; }
                @Override public FileVisitResult postVisitDirectory(Path d, IOException e) {
                    try { Files.delete(d); } catch (IOException ignored) {}
                    return FileVisitResult.CONTINUE;
                }
            });
        } catch (Exception ignored) {}
    }

    static boolean hasLeftovers(File noBackup) {
        for (String d : DIRS) if (Files.exists(new File(noBackup, d).toPath(), LinkOption.NOFOLLOW_LINKS)) return true;
        return false;
    }

    static void deleteFiles(File noBackup) {
        for (String d : DIRS) deleteTree(new File(noBackup, d));
    }
}
