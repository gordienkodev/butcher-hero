import { Radio } from "lucide-react";
import { Section } from "@/components/layout/section";

export const metadata = { title: "Источники" };

export default function Page() {
  return (
    <Section
      title={metadata.title}
      Icon={Radio}
      status="Источники ещё не проверялись"
      description="Здесь будут результаты проверки Reddit, X, YouTube, игровых сайтов и блогов."
    />
  );
}
