import { Archive } from "lucide-react";
import { Section } from "@/components/layout/section";

export const metadata = { title: "Архив" };

export default function Page() {
  return (
    <Section
      title={metadata.title}
      Icon={Archive}
      status="Выпусков пока нет"
      description="После первого сбора здесь можно будет найти дайджесты по дате."
    />
  );
}
