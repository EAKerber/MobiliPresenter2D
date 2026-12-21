// Public navigation and artwork stay separate from the canonical UI copy.
(function () {
  "use strict";
  const copy = window.CASA_UI_COPY;
  const environments = [
    { id: "cozinha", image: "/landing/assets/icons/small/cozinha.webp", featureImage: "/landing/assets/icons/large/cozinha.webp", destination: "/viewer/" },
    { id: "sala", image: "/landing/assets/icons/small/sala.webp", featureImage: "/landing/assets/icons/large/sala.webp" },
    { id: "quarto", image: "/landing/assets/icons/small/quarto.webp", featureImage: "/landing/assets/icons/large/quarto.webp" },
    { id: "escritorio", image: "/landing/assets/icons/small/escritorio.webp", featureImage: "/landing/assets/icons/large/escritorio.webp" },
    { id: "lavanderia", image: "/landing/assets/icons/small/lavanderia.webp", featureImage: "/landing/assets/icons/large/lavanderia.webp" },
  ];
  const benefits = [
    { key: "quality", icon: "/landing/assets/icons/ui/white/qualidade.svg" },
    { key: "modularity", icon: "/landing/assets/icons/ui/white/modularidade.svg" },
    { key: "price", icon: "/landing/assets/icons/ui/white/preco.svg" },
    { key: "installation", icon: "/landing/assets/icons/ui/white/entrega.svg" },
  ];
  window.CASA_PUBLIC_LANDING = Object.freeze({
    title: copy.publicPages.home.title,
    tagline: copy.home.hero.lead,
    environments: environments.map((entry) => ({ ...entry, ...copy.home.environments.items[entry.id] })),
    benefits: benefits.map(({ key, icon }) => ({ icon, label: copy.home.environments.benefitLabels[key] }))
  });
})();
