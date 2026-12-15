import Link from "next/link";
import { Icon } from "@/components/Icon";

export default function NoticePage() {
  return <main className="wrap about-page">
    <i>Philosopher’s Café</i>
    <h1>关于在场</h1>
    <p className="lead">给独自吃饭的人，一顿有人在场的饭。</p>
    <p>选一张桌子，从面前的小事说起。也可以放下手机，听一会儿雨。这里的谈话由 AI 演绎，面向成年人，不能替代专业医疗或心理支持。</p>
    <h2>桌上的书</h2>
    <p>胡塞尔桌翻阅《逻辑研究》德文扫描本。拉康、齐泽克和梅洛-庞蒂三桌使用中文概念札记。每轮有相关资料时，都能展开阅读。对话是创作，原文与札记单独标明。</p>
    <h2>离席之后</h2>
    <p>本应用不建聊天档案。发言会连同近期上下文送到服务端，启用时由 Claude 回复、Voyage 辅助检索。照片会先在浏览器缩小，再发送给服务端分析。服务商可能按各自政策保留请求或日志。</p>
    <p>手记由你选择保存，在此浏览器里可编辑或删除。允许回忆时，相关手记会随同桌的新发言发送。共用设备上，其他使用者也可能看到手记。成年确认只在当前标签页有效。</p>
    <Link href="/" className="primary"><Icon name="back"/>回到咖啡馆</Link>
  </main>;
}
