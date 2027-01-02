export interface TimelineItem {
  period?: string;
  text: string;
}

export interface TimelineEntry {
  period: string;
  company: string;
  role: string;
  items: TimelineItem[];
}

export const timelineTitle = "Experience";

export const timelineEntries: TimelineEntry[] = [
  {
    period: "2023.03–Present",
    company: "VirtualWall",
    role: "Tech Lead",
    items: [
      {
        period: "2023.03–2023",
        text: "Backend-centered product work across frontend, infrastructure, CI/CD, and smart contracts.",
      },
      {
        period: "2024–2026.04",
        text: "Platform release and reliability; later security work and organization-wide AI coding tools.",
      },
      {
        period: "2026.05–Present",
        text: "System integration after a business transfer; security and development guardrails for AI-assisted work.",
      },
    ],
  },
  {
    period: "2020.04–2023.02",
    company: "Lestas",
    role: "Backend Engineer",
    items: [
      {
        text: "In-house e-commerce. Backend in Rails and Go; later frontend, infrastructure, and CI.",
      },
    ],
  },
  {
    period: "2018.04–2020.01",
    company: "NSC",
    role: "Manufacturing",
    items: [],
  },
];
