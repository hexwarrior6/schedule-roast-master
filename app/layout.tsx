import type { Metadata } from "next";
import "./globals.css";
import "@/styles/claude-redesign.css";

export const metadata: Metadata = {
  title: "课表毒舌评价师 · Schedule Roast Master",
  description: "上传大学课表，让 AI 看看你的学期究竟有多难熬。",
  applicationName: "Schedule Roast Master",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="zh-CN"><head><link rel="preconnect" href="https://fonts.googleapis.com"/><link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous"/><link href="https://fonts.googleapis.com/css2?family=ZCOOL+KuaiLe&display=swap" rel="stylesheet"/></head><body>{children}</body></html>;
}
