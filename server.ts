import express from "express";
import path from "path";
// ... 保持您原有的导入 ...

const app = express();
app.use(express.json());

// ... 保持您原有的 API 路由 ...
// 例如: app.post("/api/activate", ...);

// Vite 中间件 (仅在本地开发环境使用)
if (process.env.NODE_ENV !== "production") {
  const { createServer } = await import("vite");
  const vite = await createServer({
    server: { middlewareMode: true },
    appType: "spa",
  });
  app.use(vite.middlewares);
} else {
  // 生产环境: 静态文件服务
  const distPath = path.join(process.cwd(), "dist");
  app.use(express.static(distPath));
  app.get("*", (req, res) => {
    res.sendFile(path.join(distPath, "index.html"));
  });
}

// --- 关键修改：适配 Vercel ---
if (process.env.NODE_ENV !== "production") {
  const PORT = 3000;
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

// 导出 app 给 Vercel 使用
export default app;