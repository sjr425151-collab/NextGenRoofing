import { CinematicHero } from "@/components/home/CinematicHero";
import { CredibilityStrip, EstimatorSection, FeaturedProjects, FinalCta, ServicesShowcase, Story, WhyNextGen } from "@/components/home/Sections";
import { pageMeta } from "@/lib/seo";

export const metadata = {
  ...pageMeta({
    title: "Toledo Roofing Contractor",
    description:
      "Second-generation roofing contractor in Toledo, OH. Roof replacement, repair and flat roofing for homes and businesses. Free inspections — call (440) 228-5933.",
    path: "/",
  }),
  title: { absolute: "Toledo Roofing Contractor | NextGen Roofing & Construction" },
};

/**
 * Home flow: hero (arrival → craft → family legacy) → proof → services → estimator → work →
 * founder → reasons → call to action. Each idea appears once; ratings live in the credibility strip.
 */
export default function Home() {
  const concept = process.env.NEXT_PUBLIC_HERO_CONCEPT === "stills" ? "stills" : "video";
  return (
    <>
      <CinematicHero concept={concept} />
      <CredibilityStrip />
      <ServicesShowcase />
      <EstimatorSection />
      <FeaturedProjects />
      <Story />
      <WhyNextGen />
      <FinalCta />
    </>
  );
}
