import { Newspaper } from "lucide-react";
import { Section } from "@/components/layout/section";

export const metadata = { title: "Дайджест" };

export default function Page() {
  return (
    <Section
      title={metadata.title}
      Icon={Newspaper}
      status="Первый выпуск ещё не сформирован"
      description="Сбор публикаций не запускался. Здесь появятся обзоры, видео и обсуждения со ссылками на оригиналы."
    />
  );
}
