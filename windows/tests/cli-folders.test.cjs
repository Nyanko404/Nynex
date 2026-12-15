const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {checkPath,resolveExe} = require("../cli.cjs");
test("CLI 資料夾、版本排序與 npm 啟動檔", {skip:process.platform !== "win32"}, t => {
  const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(),"nynex 路徑-"));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const touch = (...parts) => {
    const file = path.join(dir,...parts);
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,"");
    return fs.realpathSync(file);
  };
  const cmd=touch("codex.cmd");
  assert.equal(resolveExe("codex",dir),cmd);
  assert.equal(resolveExe("codex",'"'+cmd+'"'),cmd);
  assert.equal(resolveExe("codex",path.join(dir,"codex.ps1")),cmd);
  const root=path.join(dir,"ai.opencode.desktop");
  touch("ai.opencode.desktop","cli","2.9.0-x64","opencode-cli.exe");
  const exe=touch("ai.opencode.desktop","cli","2.10.0-x64","opencode-cli.exe");
  for (const p of [root,path.join(root,"cli"),path.dirname(exe),exe])
    assert.equal(resolveExe("opencode",p),exe);
  assert.ok(checkPath("opencode",cmd).error);
  assert.ok(checkPath("opencode",touch("other.exe")).error);
});
