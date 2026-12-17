import { Settings } from "lucide-react";
import { Section } from "@/components/layout/section";

export const metadata = { title: "Настройки" };

export default function Page() {
  return (
    <Section
      title={metadata.title}
      Icon={Settings}
      status="Настройки пока недоступны"
      description="Здесь можно будет изменить поисковые запросы, список исключений и расписание сбора."
    />
  );
}
