# 印刷双书研习台（GitHub Pages 静态复习站）
一览
https://dreada123.github.io/printing-study-/
收录并结构化整合以下两本印刷专业教材：
- 《印刷数字化流程与输出（现代精修版）》（6 大项目 + 127 道客观训练题 + 239 张原书插图）
- 《喷墨印刷（现代精修版）》（10 章核心原理 + 320 张原书插图 + 104 组数学公式 + 91 条物理符号释义）

## 功能模块
- **全书骨架**：快速浏览两本书结构、各章导读与小结，以及 91 条喷墨物理符号检索表。
- **精读阅读**：完整正文与原书插图（点击放大）、公式深色适配、“极速二刷（只看要点/图表）”模式、阅读状态打卡。
- **刷题自测**：127 道判断题/选择题即时批改、错题本过滤、随机打乱、原书回溯跳转。
- **记忆闪卡**：79 张核心要点卡 + 91 张物理符号卡，支持空格键翻卡与熟练度标记。
- **喷墨实验室**：交互式调节喷嘴直径、流速、黏度、表面张力与密度，实时观测哈根–泊肃叶“四次方效应”、Re/We/Z 窗口与液滴喷射动画。

## 部署到 GitHub Pages（2 分钟完成）
```bash
cd printing-web
git init
git add .
git commit -m "init printing study hub"
git branch -M main
git remote add origin https://github.com/<你的用户名>/<你的仓库名>.git
git push -u origin main
```
随后在 GitHub 仓库页进入 **Settings → Pages → Build and deployment → Source: Deploy from a branch (`main` / `/ (root)`)**，保存后等待约 1 分钟即可通过 `https://<你的用户名>.github.io/<你的仓库名>/` 随时访问。
