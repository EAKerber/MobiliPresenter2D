// ARC-03C. Sole authoring source: architecture/pages and architecture/fragments.
// app HTML is checked-in generated output. The real build fails closed on drift.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {dirname,join,resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
const ROOT=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const SLOT="<!-- ARC03_PRIMARY_HEADER -->";
const FRAGMENT="architecture/fragments/primary-header.fragment.html";
const ROUTES="architecture/fragments/primary-header.routes.json";
const COPY_CATALOG="app/core/ui-copy.js";
const MANIFEST="architecture/generated/primary-pages.manifest.json";
const COMPILER="scripts/compile-primary-pages.mjs";
const SOURCE_MAP_SCHEMA="M2DARC03CProvenanceMap/2";
// The route manifest owns the page list. This boundary limits the compiler
// to the three approved public outputs even if the manifest is edited.
const ALLOWED_PRIMARY_ROUTES=new Set(["/","/about/","/how-it-works/"]);
function primaryPages(routes) {
 assert.ok(Array.isArray(routes),"Primary routes must be an array");
 assert.equal(routes.length,ALLOWED_PRIMARY_ROUTES.size,"Incomplete primary routes");
 const seen=new Set();
 return routes.map(({route,source})=>{
  assert.ok(ALLOWED_PRIMARY_ROUTES.has(route)&&!seen.has(route),"Unsafe or duplicate primary route");
  seen.add(route);
  const slug=route==="/"?"root":route.slice(1,-1);
  assert.equal(source,"architecture/pages/"+slug+".page.html","Unsafe primary page source");
  return {route,source,output:route==="/"?"app/index.html":"app/"+slug+"/index.html"};
 });
}
// Viewer owns its NAV-005 header; it uses the same static-copy compiler but
// never receives the shared primary header fragment.
const VIEWER={route:"/viewer/",source:"architecture/pages/viewer.page.html",output:"app/viewer/index.html"};
const KEYS=["brandHref","ambientesHref","ambientesCurrent","howHref","howCurrent","aboutHref","aboutCurrent","whatsAppIconAriaHidden","copy.brand.homeLinkAriaLabel","copy.brand.logoAlt","copy.navigation.primaryLabel","copy.navigation.menu.open","copy.navigation.environments","copy.navigation.howItWorks","copy.navigation.about","copy.navigation.contactAriaLabel","copy.navigation.contact"];
const COPY_POINTERS={
 "copy.brand.homeLinkAriaLabel":"/brand/homeLinkAriaLabel",
 "copy.brand.logoAlt":"/brand/logoAlt",
 "copy.navigation.primaryLabel":"/navigation/primaryLabel",
 "copy.navigation.menu.open":"/navigation/menu/open",
 "copy.navigation.environments":"/navigation/environments",
 "copy.navigation.howItWorks":"/navigation/howItWorks",
 "copy.navigation.about":"/navigation/about",
 "copy.navigation.contactAriaLabel":"/navigation/contactAriaLabel",
 "copy.navigation.contact":"/navigation/contact"
};
const PAGE_COPY_POINTERS={
 "architecture/pages/viewer.page.html":{
  "copy.viewer.shell.description":"/viewer/shell/description",
  "copy.viewer.shell.title":"/viewer/shell/title",
  "copy.viewer.shell.brandLink":"/viewer/shell/brandLink",
  "copy.brand.logoAlt":"/brand/logoAlt",
  "copy.viewer.shell.back":"/viewer/shell/back",
  "copy.navigation.menu.open":"/navigation/menu/open",
  "copy.viewer.shell.navigationLabel":"/viewer/shell/navigationLabel",
  "copy.navigation.environments":"/navigation/environments",
  "copy.navigation.howItWorks":"/navigation/howItWorks",
  "copy.navigation.about":"/navigation/about",
  "copy.navigation.contactAriaLabel":"/navigation/contactAriaLabel",
  "copy.navigation.contact":"/navigation/contact",
  "copy.viewer.shell.eyebrow":"/viewer/shell/eyebrow",
  "copy.viewer.shell.heading":"/viewer/shell/heading",
  "copy.viewer.shell.instruction":"/viewer/shell/instruction",
  "copy.viewer.state.javascriptRequired":"/viewer/state/javascriptRequired",
  "copy.home.footer.environmentsLink":"/home/footer/environmentsLink"
 },
 "architecture/pages/root.page.html":{
  "copy.publicPages.home.editorial.iModerno":"/publicPages/home/editorial/iModerno",
  "copy.publicPages.home.editorial.iInteligente":"/publicPages/home/editorial/iInteligente",
  "copy.publicPages.home.editorial.iInovador":"/publicPages/home/editorial/iInovador",
  "copy.publicPages.home.editorial.iEconomico":"/publicPages/home/editorial/iEconomico",
  "copy.publicPages.home.editorial.pImagemTemporariamenteIndisponivel":"/publicPages/home/editorial/pImagemTemporariamenteIndisponivel",
  "copy.publicPages.home.editorial.pSeuAmbienteDoSeuJeito":"/publicPages/home/editorial/pSeuAmbienteDoSeuJeito",
  "copy.publicPages.home.editorial.aExplorarACozinha":"/publicPages/home/editorial/aExplorarACozinha",
  "copy.publicPages.home.editorial.pVisualizacaoEmBreve":"/publicPages/home/editorial/pVisualizacaoEmBreve",
  "copy.publicPages.home.description":"/publicPages/home/description",
  "copy.publicPages.home.title":"/publicPages/home/title",
  "copy.publicPages.home.introLabel":"/publicPages/home/introLabel",
  "copy.publicPages.home.introWords":"/publicPages/home/introWords",
  "copy.publicPages.home.campaignBrowser.heading":"/publicPages/home/campaignBrowser/heading",
  "copy.publicPages.home.campaignBrowser.searchLabel":"/publicPages/home/campaignBrowser/searchLabel",
  "copy.publicPages.home.campaignBrowser.search":"/publicPages/home/campaignBrowser/search",
  "copy.publicPages.home.campaignBrowser.campaign":"/publicPages/home/campaignBrowser/campaign",
  "copy.publicPages.home.campaignBrowser.room":"/publicPages/home/campaignBrowser/room",
  "copy.publicPages.home.campaignBrowser.viewer":"/publicPages/home/campaignBrowser/viewer",
  "copy.publicPages.home.campaignBrowser.configure":"/publicPages/home/campaignBrowser/configure",
  "copy.publicPages.home.moreInformationLabel":"/publicPages/home/moreInformationLabel",
  "copy.brand.logoAlt":"/brand/logoAlt",
  "copy.home.hero.eyebrow":"/home/hero/eyebrow",
  "copy.home.hero.heading.assemble":"/home/hero/heading/assemble",
  "copy.home.hero.heading.choose":"/home/hero/heading/choose",
  "copy.home.hero.heading.enjoy":"/home/hero/heading/enjoy",
  "copy.home.hero.lead":"/home/hero/lead",
  "copy.home.hero.description":"/home/hero/description",
  "copy.home.hero.artworkAlt":"/home/hero/artworkAlt",
  "copy.home.benefits.miniLabel":"/home/benefits/miniLabel",
  "copy.home.benefits.stripLabel":"/home/benefits/stripLabel",
  "copy.home.hero.video.groupLabel":"/home/hero/video/groupLabel",
  "copy.home.hero.video.playLabel":"/home/hero/video/playLabel",
  "copy.video.fullscreen.open":"/video/fullscreen/open",
  "copy.home.environments.eyebrow":"/home/environments/eyebrow",
  "copy.home.environments.heading":"/home/environments/heading",
  "copy.home.environments.carousel.previous":"/home/environments/carousel/previous",
  "copy.home.environments.carousel.page":"/home/environments/carousel/page",
  "copy.home.environments.carousel.next":"/home/environments/carousel/next",
  "copy.home.story.eyebrow":"/home/story/eyebrow",
  "copy.home.story.heading":"/home/story/heading",
  "copy.home.story.description":"/home/story/description",
  "copy.home.story.action":"/home/story/action",
  "copy.actions.exploreEnvironments":"/actions/exploreEnvironments",
  "copy.home.hero.aboutLink":"/home/hero/aboutLink",
  "copy.video.youtubeLink":"/video/youtubeLink",
  "copy.brand.logoAlt":"/brand/logoAlt",
  "copy.home.footer.environmentsLink":"/home/footer/environmentsLink",
  "copy.footer.tagline":"/footer/tagline"
 },
 "architecture/pages/about.page.html":{
  "copy.publicPages.about.editorial.aPularParaOConteudo":"/publicPages/about/editorial/aPularParaOConteudo",
  "copy.publicPages.about.editorial.pQuemSomos":"/publicPages/about/editorial/pQuemSomos",
  "copy.publicPages.about.editorial.h1UmaVidaInteiraDeMarcenaria":"/publicPages/about/editorial/h1UmaVidaInteiraDeMarcenaria",
  "copy.publicPages.about.editorial.pACasaEmModulosNasceu":"/publicPages/about/editorial/pACasaEmModulosNasceu",
  "copy.publicPages.about.editorial.spanExperienciaQueAtravessaGeracoes":"/publicPages/about/editorial/spanExperienciaQueAtravessaGeracoes",
  "copy.publicPages.about.editorial.strongDoPrimeiroMovel":"/publicPages/about/editorial/strongDoPrimeiroMovel",
  "copy.publicPages.about.editorial.strongAProducaoEmEscala":"/publicPages/about/editorial/strongAProducaoEmEscala",
  "copy.publicPages.about.editorial.spanConhecimentoAplicadoEmCadaEtapa":"/publicPages/about/editorial/spanConhecimentoAplicadoEmCadaEtapa",
  "copy.publicPages.about.editorial.spanAsRaizes":"/publicPages/about/editorial/spanAsRaizes",
  "copy.publicPages.about.editorial.h2UmOficioAprendidoDesdeA":"/publicPages/about/editorial/h2UmOficioAprendidoDesdeA",
  "copy.publicPages.about.editorial.pEssaHistoriaComecaComVolmir":"/publicPages/about/editorial/pEssaHistoriaComecaComVolmir",
  "copy.publicPages.about.editorial.pComOPassarDosAnos":"/publicPages/about/editorial/pComOPassarDosAnos",
  "copy.publicPages.about.editorial.spanApartamentosMobiliados":"/publicPages/about/editorial/spanApartamentosMobiliados",
  "copy.publicPages.about.editorial.spanEmUmaUnicaOperacao":"/publicPages/about/editorial/spanEmUmaUnicaOperacao",
  "copy.publicPages.about.editorial.pProducaoEmLargaEscala":"/publicPages/about/editorial/pProducaoEmLargaEscala",
  "copy.publicPages.about.editorial.h2PrecisaoQueSeRepeteQualidade":"/publicPages/about/editorial/h2PrecisaoQueSeRepeteQualidade",
  "copy.publicPages.about.editorial.pMasFoiNaProducaoEm":"/publicPages/about/editorial/pMasFoiNaProducaoEm",
  "copy.publicPages.about.editorial.pAoLongoDeSuaCarreira":"/publicPages/about/editorial/pAoLongoDeSuaCarreira",
  "copy.publicPages.about.editorial.pOVerdadeiroSucessoDessasRealizacoes":"/publicPages/about/editorial/pOVerdadeiroSucessoDessasRealizacoes",
  "copy.publicPages.about.editorial.spanOQueAprendemos":"/publicPages/about/editorial/spanOQueAprendemos",
  "copy.publicPages.about.editorial.h2ExcelenciaTambemESaberProduzir":"/publicPages/about/editorial/h2ExcelenciaTambemESaberProduzir",
  "copy.publicPages.about.editorial.pAfinalProduzirUmMovelCom":"/publicPages/about/editorial/pAfinalProduzirUmMovelCom",
  "copy.publicPages.about.editorial.pDaExperienciaAInovacao":"/publicPages/about/editorial/pDaExperienciaAInovacao",
  "copy.publicPages.about.editorial.h2EEJustamenteDessaExperiencia":"/publicPages/about/editorial/h2EEJustamenteDessaExperiencia",
  "copy.publicPages.about.editorial.pTrouxemosParaOMobiliarioResidencial":"/publicPages/about/editorial/pTrouxemosParaOMobiliarioResidencial",
  "copy.publicPages.about.editorial.pPorqueAcreditamosQueAInovacao":"/publicPages/about/editorial/pPorqueAcreditamosQueAInovacao",
  "copy.publicPages.about.editorial.pCasaEmModulosAExperiencia":"/publicPages/about/editorial/pCasaEmModulosAExperiencia",
  "copy.publicPages.about.editorial.aVejaComoFunciona":"/publicPages/about/editorial/aVejaComoFunciona",
  "copy.publicPages.about.description":"/publicPages/about/description",
  "copy.publicPages.about.title":"/publicPages/about/title",
  "copy.publicPages.about.productionExperienceLabel":"/publicPages/about/productionExperienceLabel",
  "copy.actions.exploreEnvironments":"/actions/exploreEnvironments",
  "copy.footer.homeLink":"/footer/homeLink",
  "copy.brand.logoAlt":"/brand/logoAlt",
  "copy.footer.tagline":"/footer/tagline"
 },
 "architecture/pages/how-it-works.page.html":{
  "copy.publicPages.howItWorks.editorial.pComoFunciona":"/publicPages/howItWorks/editorial/pComoFunciona",
  "copy.publicPages.howItWorks.editorial.h1AEvolucaoDoMovel":"/publicPages/howItWorks/editorial/h1AEvolucaoDoMovel",
  "copy.publicPages.howItWorks.editorial.emSobMedida":"/publicPages/howItWorks/editorial/emSobMedida",
  "copy.publicPages.howItWorks.editorial.pQualidadeInteligenciaEValoresAcessiveis":"/publicPages/howItWorks/editorial/pQualidadeInteligenciaEValoresAcessiveis",
  "copy.publicPages.howItWorks.editorial.pParaQuemPesquisaComparaE":"/publicPages/howItWorks/editorial/pParaQuemPesquisaComparaE",
  "copy.publicPages.howItWorks.editorial.aVejaComoFunciona":"/publicPages/howItWorks/editorial/aVejaComoFunciona",
  "copy.publicPages.howItWorks.editorial.pConhecaAProposta":"/publicPages/howItWorks/editorial/pConhecaAProposta",
  "copy.publicPages.howItWorks.editorial.h2UmaNovaFormaDePensar":"/publicPages/howItWorks/editorial/h2UmaNovaFormaDePensar",
  "copy.publicPages.howItWorks.editorial.pQualidadeDeMarcenariaInteligenciaDe":"/publicPages/howItWorks/editorial/pQualidadeDeMarcenariaInteligenciaDe",
  "copy.publicPages.howItWorks.editorial.pNossaOrigem":"/publicPages/howItWorks/editorial/pNossaOrigem",
  "copy.publicPages.howItWorks.editorial.h2UmaNovaFormaDePensar2":"/publicPages/howItWorks/editorial/h2UmaNovaFormaDePensar2",
  "copy.publicPages.howItWorks.editorial.pQuandoChegaOMomentoDe":"/publicPages/howItWorks/editorial/pQuandoChegaOMomentoDe",
  "copy.publicPages.howItWorks.editorial.strongComoTerUmMovelBonito":"/publicPages/howItWorks/editorial/strongComoTerUmMovelBonito",
  "copy.publicPages.howItWorks.editorial.pFoiTentandoResponderAEssa":"/publicPages/howItWorks/editorial/pFoiTentandoResponderAEssa",
  "copy.publicPages.howItWorks.editorial.pNaoParaCriarSimplesmenteMais":"/publicPages/howItWorks/editorial/pNaoParaCriarSimplesmenteMais",
  "copy.publicPages.howItWorks.editorial.pMasParaProporUmaNova":"/publicPages/howItWorks/editorial/pMasParaProporUmaNova",
  "copy.publicPages.howItWorks.editorial.pUmaManeiraQueReuneAquilo":"/publicPages/howItWorks/editorial/pUmaManeiraQueReuneAquilo",
  "copy.publicPages.howItWorks.editorial.strongQualidadeDeMarcenariaInteligenciaDe":"/publicPages/howItWorks/editorial/strongQualidadeDeMarcenariaInteligenciaDe",
  "copy.publicPages.howItWorks.editorial.pAsFundacoesDaCasaEm":"/publicPages/howItWorks/editorial/pAsFundacoesDaCasaEm",
  "copy.publicPages.howItWorks.editorial.h2OQueSustentaEssaNova":"/publicPages/howItWorks/editorial/h2OQueSustentaEssaNova",
  "copy.publicPages.howItWorks.editorial.strongEvoluirAFormaDeProduzir":"/publicPages/howItWorks/editorial/strongEvoluirAFormaDeProduzir",
  "copy.publicPages.howItWorks.editorial.smallUmaIndustriaMaisInteligentePara":"/publicPages/howItWorks/editorial/smallUmaIndustriaMaisInteligentePara",
  "copy.publicPages.howItWorks.editorial.pAConstrucaoCivilEvoluiuOs":"/publicPages/howItWorks/editorial/pAConstrucaoCivilEvoluiuOs",
  "copy.publicPages.howItWorks.editorial.pACasaEmModulosNasce":"/publicPages/howItWorks/editorial/pACasaEmModulosNasce",
  "copy.publicPages.howItWorks.editorial.strongEficienciaComLiberdade":"/publicPages/howItWorks/editorial/strongEficienciaComLiberdade",
  "copy.publicPages.howItWorks.editorial.smallPadronizarProcessosSemPadronizarPessoas":"/publicPages/howItWorks/editorial/smallPadronizarProcessosSemPadronizarPessoas",
  "copy.publicPages.howItWorks.editorial.pProduzirMelhorParaCustarMenos":"/publicPages/howItWorks/editorial/pProduzirMelhorParaCustarMenos",
  "copy.publicPages.howItWorks.editorial.pDarLiberdadeParaOCliente":"/publicPages/howItWorks/editorial/pDarLiberdadeParaOCliente",
  "copy.publicPages.howItWorks.editorial.strongTransparenciaFazParteDoProduto":"/publicPages/howItWorks/editorial/strongTransparenciaFazParteDoProduto",
  "copy.publicPages.howItWorks.editorial.smallSemLetrasPequenasSemPegadinhas":"/publicPages/howItWorks/editorial/smallSemLetrasPequenasSemPegadinhas",
  "copy.publicPages.howItWorks.editorial.pVoceEntendeOQueEsta":"/publicPages/howItWorks/editorial/pVoceEntendeOQueEsta",
  "copy.publicPages.howItWorks.editorial.strongSemLetrasPequenasSemPegadinhas":"/publicPages/howItWorks/editorial/strongSemLetrasPequenasSemPegadinhas",
  "copy.publicPages.howItWorks.editorial.pPorqueTransparenciaParaNosNao":"/publicPages/howItWorks/editorial/pPorqueTransparenciaParaNosNao",
  "copy.publicPages.howItWorks.editorial.strongFazParteDoProduto":"/publicPages/howItWorks/editorial/strongFazParteDoProduto",
  "copy.publicPages.howItWorks.editorial.pTresFormasDeAtenderNecessidades":"/publicPages/howItWorks/editorial/pTresFormasDeAtenderNecessidades",
  "copy.publicPages.howItWorks.editorial.h2OQueMudaEmCada":"/publicPages/howItWorks/editorial/h2OQueMudaEmCada",
  "copy.publicPages.howItWorks.editorial.pAsCaracteristicasVariamConformeProduto":"/publicPages/howItWorks/editorial/pAsCaracteristicasVariamConformeProduto",
  "copy.publicPages.howItWorks.editorial.pTudoComecaPeloEmpreendimento":"/publicPages/howItWorks/editorial/pTudoComecaPeloEmpreendimento",
  "copy.publicPages.howItWorks.editorial.h2EstudoPrimeiroSolucoesCertasDesde":"/publicPages/howItWorks/editorial/h2EstudoPrimeiroSolucoesCertasDesde",
  "copy.publicPages.howItWorks.editorial.pAntesDeVenderQualquerMovel":"/publicPages/howItWorks/editorial/pAntesDeVenderQualquerMovel",
  "copy.publicPages.howItWorks.editorial.pAPartirDesseEstudoDesenvolvemos":"/publicPages/howItWorks/editorial/pAPartirDesseEstudoDesenvolvemos",
  "copy.publicPages.howItWorks.editorial.figcaptionEsquemaConceitualDeEstudoDo":"/publicPages/howItWorks/editorial/figcaptionEsquemaConceitualDeEstudoDo",
  "copy.publicPages.howItWorks.editorial.strongPlantasEDimensoes":"/publicPages/howItWorks/editorial/strongPlantasEDimensoes",
  "copy.publicPages.howItWorks.editorial.pAnalisamosAsMedidasProporcoesE":"/publicPages/howItWorks/editorial/pAnalisamosAsMedidasProporcoesE",
  "copy.publicPages.howItWorks.editorial.strongCirculacaoEErgonomia":"/publicPages/howItWorks/editorial/strongCirculacaoEErgonomia",
  "copy.publicPages.howItWorks.editorial.pObservamosPassagensAberturasEA":"/publicPages/howItWorks/editorial/pObservamosPassagensAberturasEA",
  "copy.publicPages.howItWorks.editorial.strongNecessidadesDeArmazenamento":"/publicPages/howItWorks/editorial/strongNecessidadesDeArmazenamento",
  "copy.publicPages.howItWorks.editorial.pDesenvolvemosSolucoesParaAsNecessidades":"/publicPages/howItWorks/editorial/pDesenvolvemosSolucoesParaAsNecessidades",
  "copy.publicPages.howItWorks.editorial.pSolucoesQueSeCombinam":"/publicPages/howItWorks/editorial/pSolucoesQueSeCombinam",
  "copy.publicPages.howItWorks.editorial.h2UmaBaseModularMuitasComposicoes":"/publicPages/howItWorks/editorial/h2UmaBaseModularMuitasComposicoes",
  "copy.publicPages.howItWorks.editorial.pORepertorioInternoReuneSolucoes":"/publicPages/howItWorks/editorial/pORepertorioInternoReuneSolucoes",
  "copy.publicPages.howItWorks.editorial.pEntreOsExemplosEstaoModulos":"/publicPages/howItWorks/editorial/pEntreOsExemplosEstaoModulos",
  "copy.publicPages.howItWorks.editorial.figcaptionModuloAereo":"/publicPages/howItWorks/editorial/figcaptionModuloAereo",
  "copy.publicPages.howItWorks.editorial.figcaptionTorre":"/publicPages/howItWorks/editorial/figcaptionTorre",
  "copy.publicPages.howItWorks.editorial.figcaptionModuloInferior":"/publicPages/howItWorks/editorial/figcaptionModuloInferior",
  "copy.publicPages.howItWorks.editorial.figcaptionArmario":"/publicPages/howItWorks/editorial/figcaptionArmario",
  "copy.publicPages.howItWorks.editorial.strongEstudadosEmConjuntoSemDeixar":"/publicPages/howItWorks/editorial/strongEstudadosEmConjuntoSemDeixar",
  "copy.publicPages.howItWorks.editorial.pVoceEscolheCombinacoesEAcabamentos":"/publicPages/howItWorks/editorial/pVoceEscolheCombinacoesEAcabamentos",
  "copy.publicPages.howItWorks.editorial.pEconomiaNoProcesso":"/publicPages/howItWorks/editorial/pEconomiaNoProcesso",
  "copy.publicPages.howItWorks.editorial.h2PorQueCustaMenos":"/publicPages/howItWorks/editorial/h2PorQueCustaMenos",
  "copy.publicPages.howItWorks.editorial.pNaMarcenariaIndividualCadaProjeto":"/publicPages/howItWorks/editorial/pNaMarcenariaIndividualCadaProjeto",
  "copy.publicPages.howItWorks.editorial.h3CompraEmEscala":"/publicPages/howItWorks/editorial/h3CompraEmEscala",
  "copy.publicPages.howItWorks.editorial.pMaisVolumeConcentradoAmpliaO":"/publicPages/howItWorks/editorial/pMaisVolumeConcentradoAmpliaO",
  "copy.publicPages.howItWorks.editorial.h3ComprasColetivas":"/publicPages/howItWorks/editorial/h3ComprasColetivas",
  "copy.publicPages.howItWorks.editorial.pUmaBaseComumAtendeDiferentes":"/publicPages/howItWorks/editorial/pUmaBaseComumAtendeDiferentes",
  "copy.publicPages.howItWorks.editorial.h3ProducaoPlanejada":"/publicPages/howItWorks/editorial/h3ProducaoPlanejada",
  "copy.publicPages.howItWorks.editorial.pProcessosRepetiveisAjudamAOrganizar":"/publicPages/howItWorks/editorial/pProcessosRepetiveisAjudamAOrganizar",
  "copy.publicPages.howItWorks.editorial.h3AproveitamentoDeMaterial":"/publicPages/howItWorks/editorial/h3AproveitamentoDeMaterial",
  "copy.publicPages.howItWorks.editorial.pPlanosDeCorteOrganizadosAjudam":"/publicPages/howItWorks/editorial/pPlanosDeCorteOrganizadosAjudam",
  "copy.publicPages.howItWorks.editorial.h3EngenhariaJaEstudada":"/publicPages/howItWorks/editorial/h3EngenhariaJaEstudada",
  "copy.publicPages.howItWorks.editorial.pSolucoesBaseNaoPrecisamSer":"/publicPages/howItWorks/editorial/pSolucoesBaseNaoPrecisamSer",
  "copy.publicPages.howItWorks.editorial.h3MenosRetrabalho":"/publicPages/howItWorks/editorial/h3MenosRetrabalho",
  "copy.publicPages.howItWorks.editorial.pPadroesEConferenciasContribuemPara":"/publicPages/howItWorks/editorial/pPadroesEConferenciasContribuemPara",
  "copy.publicPages.howItWorks.editorial.pAEconomiaEstaNaForma":"/publicPages/howItWorks/editorial/pAEconomiaEstaNaForma",
  "copy.publicPages.howItWorks.editorial.pEscolhaNoSeuRitmo":"/publicPages/howItWorks/editorial/pEscolhaNoSeuRitmo",
  "copy.publicPages.howItWorks.editorial.h2ComecePeloQueVocePrecisa":"/publicPages/howItWorks/editorial/h2ComecePeloQueVocePrecisa",
  "copy.publicPages.howItWorks.editorial.pAChegadaAUmNovo":"/publicPages/howItWorks/editorial/pAChegadaAUmNovo",
  "copy.publicPages.howItWorks.editorial.strongCozinha":"/publicPages/howItWorks/editorial/strongCozinha",
  "copy.publicPages.howItWorks.editorial.spanComecePeloAmbientePrioritario":"/publicPages/howItWorks/editorial/spanComecePeloAmbientePrioritario",
  "copy.publicPages.howItWorks.editorial.strongLavanderia":"/publicPages/howItWorks/editorial/strongLavanderia",
  "copy.publicPages.howItWorks.editorial.spanAcrescenteOQueFizerSentido":"/publicPages/howItWorks/editorial/spanAcrescenteOQueFizerSentido",
  "copy.publicPages.howItWorks.editorial.strongSala":"/publicPages/howItWorks/editorial/strongSala",
  "copy.publicPages.howItWorks.editorial.spanIncluaOutrosAmbientesNoSeu":"/publicPages/howItWorks/editorial/spanIncluaOutrosAmbientesNoSeu",
  "copy.publicPages.howItWorks.editorial.strongQuarto":"/publicPages/howItWorks/editorial/strongQuarto",
  "copy.publicPages.howItWorks.editorial.spanCompleteEmOutroMomento":"/publicPages/howItWorks/editorial/spanCompleteEmOutroMomento",
  "copy.publicPages.howItWorks.editorial.strongEscritorio":"/publicPages/howItWorks/editorial/strongEscritorio",
  "copy.publicPages.howItWorks.editorial.spanContinueQuandoQuiser":"/publicPages/howItWorks/editorial/spanContinueQuandoQuiser",
  "copy.publicPages.howItWorks.editorial.pEscolhasQueDaoPersonalidade":"/publicPages/howItWorks/editorial/pEscolhasQueDaoPersonalidade",
  "copy.publicPages.howItWorks.editorial.h2AcabamentosEDetalhesDoSeu":"/publicPages/howItWorks/editorial/h2AcabamentosEDetalhesDoSeu",
  "copy.publicPages.howItWorks.editorial.pCombineModulosCoresPadroesE":"/publicPages/howItWorks/editorial/pCombineModulosCoresPadroesE",
  "copy.publicPages.howItWorks.editorial.pPadronizadoPorDentroSeuPor":"/publicPages/howItWorks/editorial/pPadronizadoPorDentroSeuPor",
  "copy.publicPages.howItWorks.editorial.figcaptionCoresEAcabamentos":"/publicPages/howItWorks/editorial/figcaptionCoresEAcabamentos",
  "copy.publicPages.howItWorks.editorial.figcaptionPuxadoresLineares":"/publicPages/howItWorks/editorial/figcaptionPuxadoresLineares",
  "copy.publicPages.howItWorks.editorial.figcaptionPuxadoresTipoBotao":"/publicPages/howItWorks/editorial/figcaptionPuxadoresTipoBotao",
  "copy.publicPages.howItWorks.editorial.pEficienciaNoProcesso":"/publicPages/howItWorks/editorial/pEficienciaNoProcesso",
  "copy.publicPages.howItWorks.editorial.h3AEconomiaVemDaOrganizacao":"/publicPages/howItWorks/editorial/h3AEconomiaVemDaOrganizacao",
  "copy.publicPages.howItWorks.editorial.pEquipamentosEspecializadosProducaoEmSerie":"/publicPages/howItWorks/editorial/pEquipamentosEspecializadosProducaoEmSerie",
  "copy.publicPages.howItWorks.editorial.strongCorte":"/publicPages/howItWorks/editorial/strongCorte",
  "copy.publicPages.howItWorks.editorial.pPlanosDeCorteOrganizamAs":"/publicPages/howItWorks/editorial/pPlanosDeCorteOrganizamAs",
  "copy.publicPages.howItWorks.editorial.strongUsinagemEFuracao":"/publicPages/howItWorks/editorial/strongUsinagemEFuracao",
  "copy.publicPages.howItWorks.editorial.pEquipamentosEspecializadosRepetemEncaixesE":"/publicPages/howItWorks/editorial/pEquipamentosEspecializadosRepetemEncaixesE",
  "copy.publicPages.howItWorks.editorial.strongAcabamento":"/publicPages/howItWorks/editorial/strongAcabamento",
  "copy.publicPages.howItWorks.editorial.pASequenciaDeProducaoPrepara":"/publicPages/howItWorks/editorial/pASequenciaDeProducaoPrepara",
  "copy.publicPages.howItWorks.editorial.strongMontagemEControle":"/publicPages/howItWorks/editorial/strongMontagemEControle",
  "copy.publicPages.howItWorks.editorial.pUmaEquipeExperienteConfereComponentes":"/publicPages/howItWorks/editorial/pUmaEquipeExperienteConfereComponentes",
  "copy.publicPages.howItWorks.editorial.pMateriaisEComponentes":"/publicPages/howItWorks/editorial/pMateriaisEComponentes",
  "copy.publicPages.howItWorks.editorial.h2QualidadeDefinidaEmCadaDetalhe":"/publicPages/howItWorks/editorial/h2QualidadeDefinidaEmCadaDetalhe",
  "copy.publicPages.howItWorks.editorial.pCaixariaEmMdfFundosRevestidos":"/publicPages/howItWorks/editorial/pCaixariaEmMdfFundosRevestidos",
  "copy.publicPages.howItWorks.editorial.h3CaixariaEPortas":"/publicPages/howItWorks/editorial/h3CaixariaEPortas",
  "copy.publicPages.howItWorks.editorial.pMdfDe18MmPara":"/publicPages/howItWorks/editorial/pMdfDe18MmPara",
  "copy.publicPages.howItWorks.editorial.h3Fundos":"/publicPages/howItWorks/editorial/h3Fundos",
  "copy.publicPages.howItWorks.editorial.pMdfDe6MmCom":"/publicPages/howItWorks/editorial/pMdfDe6MmCom",
  "copy.publicPages.howItWorks.editorial.h3Dobradicas":"/publicPages/howItWorks/editorial/h3Dobradicas",
  "copy.publicPages.howItWorks.editorial.pAmortecimentoParaUmFechamentoMais":"/publicPages/howItWorks/editorial/pAmortecimentoParaUmFechamentoMais",
  "copy.publicPages.howItWorks.editorial.h3Corredicas":"/publicPages/howItWorks/editorial/h3Corredicas",
  "copy.publicPages.howItWorks.editorial.pTelescopicasReforcadasEspecificadasParaUso":"/publicPages/howItWorks/editorial/pTelescopicasReforcadasEspecificadasParaUso",
  "copy.publicPages.howItWorks.editorial.pAConfiguracaoDeCadaModulo":"/publicPages/howItWorks/editorial/pAConfiguracaoDeCadaModulo",
  "copy.publicPages.howItWorks.editorial.pComoFuncionaNaPratica":"/publicPages/howItWorks/editorial/pComoFuncionaNaPratica",
  "copy.publicPages.howItWorks.editorial.h2DaEscolhaDoAmbienteA":"/publicPages/howItWorks/editorial/h2DaEscolhaDoAmbienteA",
  "copy.publicPages.howItWorks.editorial.pUmCaminhoClaroParaDefinir":"/publicPages/howItWorks/editorial/pUmCaminhoClaroParaDefinir",
  "copy.publicPages.howItWorks.editorial.h3EscolhaOAmbiente":"/publicPages/howItWorks/editorial/h3EscolhaOAmbiente",
  "copy.publicPages.howItWorks.editorial.pCozinhaSalaQuartoEscritorioOu":"/publicPages/howItWorks/editorial/pCozinhaSalaQuartoEscritorioOu",
  "copy.publicPages.howItWorks.editorial.h3EscolhaOsModulos":"/publicPages/howItWorks/editorial/h3EscolhaOsModulos",
  "copy.publicPages.howItWorks.editorial.pVejaAsSolucoesPrevistasPara":"/publicPages/howItWorks/editorial/pVejaAsSolucoesPrevistasPara",
  "copy.publicPages.howItWorks.editorial.h3MonteAComposicao":"/publicPages/howItWorks/editorial/h3MonteAComposicao",
  "copy.publicPages.howItWorks.editorial.pCombineAsPecasParaO":"/publicPages/howItWorks/editorial/pCombineAsPecasParaO",
  "copy.publicPages.howItWorks.editorial.h3DefinaAcabamentos":"/publicPages/howItWorks/editorial/h3DefinaAcabamentos",
  "copy.publicPages.howItWorks.editorial.pEscolhaEntreAsOpcoesDisponiveis":"/publicPages/howItWorks/editorial/pEscolhaEntreAsOpcoesDisponiveis",
  "copy.publicPages.howItWorks.editorial.h3FacaAConferenciaTecnica":"/publicPages/howItWorks/editorial/h3FacaAConferenciaTecnica",
  "copy.publicPages.howItWorks.editorial.pReviseMedidasECondicoesAntes":"/publicPages/howItWorks/editorial/pReviseMedidasECondicoesAntes",
  "copy.publicPages.howItWorks.editorial.h3ProducaoDosModulos":"/publicPages/howItWorks/editorial/h3ProducaoDosModulos",
  "copy.publicPages.howItWorks.editorial.pAsPecasSeguemParaFabricacao":"/publicPages/howItWorks/editorial/pAsPecasSeguemParaFabricacao",
  "copy.publicPages.howItWorks.editorial.pTransparenciaEmTodasAsEtapas":"/publicPages/howItWorks/editorial/pTransparenciaEmTodasAsEtapas",
  "copy.publicPages.howItWorks.editorial.h3TudoClaroAntesDaContratacao":"/publicPages/howItWorks/editorial/h3TudoClaroAntesDaContratacao",
  "copy.publicPages.howItWorks.editorial.pAntesDaDecisaoCadaProposta":"/publicPages/howItWorks/editorial/pAntesDaDecisaoCadaProposta",
  "copy.publicPages.howItWorks.editorial.pAsCondicoesAplicaveisConstamNa":"/publicPages/howItWorks/editorial/pAsCondicoesAplicaveisConstamNa",
  "copy.publicPages.howItWorks.editorial.pOpcao1":"/publicPages/howItWorks/editorial/pOpcao1",
  "copy.publicPages.howItWorks.editorial.h3InstalacaoPelaEquipe":"/publicPages/howItWorks/editorial/h3InstalacaoPelaEquipe",
  "copy.publicPages.howItWorks.editorial.pUmaEquipeTecnicaEspecializadaFaz":"/publicPages/howItWorks/editorial/pUmaEquipeTecnicaEspecializadaFaz",
  "copy.publicPages.howItWorks.editorial.pOpcao2":"/publicPages/howItWorks/editorial/pOpcao2",
  "copy.publicPages.howItWorks.editorial.h3RetiradaNoPontoDefinido":"/publicPages/howItWorks/editorial/h3RetiradaNoPontoDefinido",
  "copy.publicPages.howItWorks.editorial.pOsModulosSaoConferidosE":"/publicPages/howItWorks/editorial/pOsModulosSaoConferidosE",
  "copy.publicPages.howItWorks.editorial.pQualidadeDeMarcenariaInteligenciaDe2":"/publicPages/howItWorks/editorial/pQualidadeDeMarcenariaInteligenciaDe2",
  "copy.publicPages.howItWorks.editorial.h2EconomiaParaASuaVida":"/publicPages/howItWorks/editorial/h2EconomiaParaASuaVida",
  "copy.publicPages.howItWorks.editorial.pUmProjetoPensadoParaO":"/publicPages/howItWorks/editorial/pUmProjetoPensadoParaO",
  "copy.publicPages.howItWorks.editorial.pSeuEspacoDoSeuJeito":"/publicPages/howItWorks/editorial/pSeuEspacoDoSeuJeito",
  "copy.publicPages.howItWorks.editorial.aConhecaOsAmbientes":"/publicPages/howItWorks/editorial/aConhecaOsAmbientes",
  "copy.publicPages.howItWorks.editorial.spanCondicaoEspecial":"/publicPages/howItWorks/editorial/spanCondicaoEspecial",
  "copy.publicPages.howItWorks.editorial.strong3Meses":"/publicPages/howItWorks/editorial/strong3Meses",
  "copy.publicPages.howItWorks.editorial.h2LancamentoDesteEmpreendimento":"/publicPages/howItWorks/editorial/h2LancamentoDesteEmpreendimento",
  "copy.publicPages.howItWorks.editorial.pAConcentracaoDePedidosDurante":"/publicPages/howItWorks/editorial/pAConcentracaoDePedidosDurante",
  "copy.publicPages.howItWorks.editorial.pAsImagensDestaPaginaSao":"/publicPages/howItWorks/editorial/pAsImagensDestaPaginaSao",
  "copy.publicPages.howItWorks.description":"/publicPages/howItWorks/description",
  "copy.publicPages.howItWorks.title":"/publicPages/howItWorks/title",
  "copy.publicPages.howItWorks.studyAspects":"/publicPages/howItWorks/studyAspects",
  "copy.publicPages.howItWorks.receivingOptions":"/publicPages/howItWorks/receivingOptions",
  "copy.publicPages.howItWorks.launchNotice":"/publicPages/howItWorks/launchNotice",
  "copy.publicPages.howItWorks.launchDuration":"/publicPages/howItWorks/launchDuration",
  "copy.video.fullscreen.open":"/video/fullscreen/open",
  "copy.publicPages.howItWorks.images.openingRoom":"/publicPages/howItWorks/images/openingRoom",
  "copy.publicPages.howItWorks.images.moduleDimensions":"/publicPages/howItWorks/images/moduleDimensions",
  "copy.publicPages.howItWorks.images.floorPlan":"/publicPages/howItWorks/images/floorPlan",
  "copy.publicPages.howItWorks.images.wallCabinet":"/publicPages/howItWorks/images/wallCabinet",
  "copy.publicPages.howItWorks.images.tallUnit":"/publicPages/howItWorks/images/tallUnit",
  "copy.publicPages.howItWorks.images.sinkBase":"/publicPages/howItWorks/images/sinkBase",
  "copy.publicPages.howItWorks.images.twoDoorCabinet":"/publicPages/howItWorks/images/twoDoorCabinet",
  "copy.publicPages.howItWorks.images.moduleComposition":"/publicPages/howItWorks/images/moduleComposition",
  "copy.publicPages.howItWorks.images.panels":"/publicPages/howItWorks/images/panels",
  "copy.publicPages.howItWorks.images.platform":"/publicPages/howItWorks/images/platform",
  "copy.publicPages.howItWorks.images.repeatedModules":"/publicPages/howItWorks/images/repeatedModules",
  "copy.publicPages.howItWorks.images.sheetCutting":"/publicPages/howItWorks/images/sheetCutting",
  "copy.publicPages.howItWorks.images.spaceStudy":"/publicPages/howItWorks/images/spaceStudy",
  "copy.publicPages.howItWorks.images.inspection":"/publicPages/howItWorks/images/inspection",
  "copy.publicPages.howItWorks.images.finishSamples":"/publicPages/howItWorks/images/finishSamples",
  "copy.publicPages.howItWorks.images.linearHandles":"/publicPages/howItWorks/images/linearHandles",
  "copy.publicPages.howItWorks.images.knobHandles":"/publicPages/howItWorks/images/knobHandles",
  "copy.publicPages.howItWorks.images.closingRoom":"/publicPages/howItWorks/images/closingRoom",
  "copy.video.presentationTitle":"/video/presentationTitle",
  "copy.video.youtubeLink":"/video/youtubeLink",
  "copy.footer.homeLink":"/footer/homeLink",
  "copy.brand.logoAlt":"/brand/logoAlt",
  "copy.footer.tagline":"/footer/tagline",
  "copy.comparison.labels.adaptation":"/comparison/labels/adaptation",
  "copy.comparison.labels.quality":"/comparison/labels/quality",
  "copy.comparison.labels.personalization":"/comparison/labels/personalization",
  "copy.comparison.labels.cost":"/comparison/labels/cost",
  "copy.comparison.labels.stagedPurchase":"/comparison/labels/stagedPurchase",
  "copy.comparison.labels.production":"/comparison/labels/production",
  "copy.comparison.cards.readyMade":"/comparison/cards/readyMade",
  "copy.comparison.cards.traditional":"/comparison/cards/traditional",
  "copy.comparison.cards.modular":"/comparison/cards/modular",
  "copy.comparison.details.readyMade.adaptation":"/comparison/details/readyMade/adaptation",
  "copy.comparison.details.readyMade.quality":"/comparison/details/readyMade/quality",
  "copy.comparison.details.readyMade.personalization":"/comparison/details/readyMade/personalization",
  "copy.comparison.details.readyMade.cost":"/comparison/details/readyMade/cost",
  "copy.comparison.details.readyMade.stagedPurchase":"/comparison/details/readyMade/stagedPurchase",
  "copy.comparison.details.readyMade.production":"/comparison/details/readyMade/production",
  "copy.comparison.details.traditional.adaptation":"/comparison/details/traditional/adaptation",
  "copy.comparison.details.traditional.quality":"/comparison/details/traditional/quality",
  "copy.comparison.details.traditional.personalization":"/comparison/details/traditional/personalization",
  "copy.comparison.details.traditional.cost":"/comparison/details/traditional/cost",
  "copy.comparison.details.traditional.stagedPurchase":"/comparison/details/traditional/stagedPurchase",
  "copy.comparison.details.traditional.production":"/comparison/details/traditional/production",
  "copy.comparison.details.modular.adaptation":"/comparison/details/modular/adaptation",
  "copy.comparison.details.modular.quality":"/comparison/details/modular/quality",
  "copy.comparison.details.modular.personalization":"/comparison/details/modular/personalization",
  "copy.comparison.details.modular.cost":"/comparison/details/modular/cost",
  "copy.comparison.details.modular.stagedPurchase":"/comparison/details/modular/stagedPurchase",
  "copy.comparison.details.modular.production":"/comparison/details/modular/production"
 }
};
const require=createRequire(import.meta.url);
function canonicalText(value) { return value.replace(/\r\n/g,"\n"); }
async function readCanonical(path) {
 return canonicalText(await readFile(join(ROOT,path),"utf8"));
}
function gitBlobSha(data) {
 const canonical=canonicalText(data);
 return createHash("sha1").update("blob "+Buffer.byteLength(canonical)+"\0").update(canonical).digest("hex");
}
function headerHasClass(source,className) {
 return [...source.matchAll(/<header\b([^>]*)>/gi)].some(([,attributes])=>{
  const match=attributes.match(/\bclass\s*=\s*(["'])(.*?)\1/i);
  return match?.[2].split(/\s+/).includes(className)===true;
 });
}
function codePointLength(value) { return Array.from(value).length; }
function appendMapped(parts,segments,offset,value,transform,origin) {
 const start=offset,end=start+codePointLength(value);
 parts.push(value);
 if(end>start)segments.push({output:{start,end},transform,origin});
 return end;
}
function renderPageCopy(source,path,sourceBase,catalog) {
 const allowed=PAGE_COPY_POINTERS[path]||{};
 const parts=[],segments=[];let outputOffset=0,cursor=0;
 for(const match of source.matchAll(/\{\{([^{}]+)\}\}/g)) {
  const key=match[1],pointer=allowed[key];
  assert.equal(typeof pointer,"string","Page copy placeholder is not approved for "+path+": "+key);
  const literal=source.slice(cursor,match.index);
  if(literal) {
   const sourceStart=sourceBase+codePointLength(source.slice(0,cursor));
   outputOffset=appendMapped(parts,segments,outputOffset,literal,"copy",{
    kind:"page",path,range:{start:sourceStart,end:sourceStart+codePointLength(literal)}
   });
  }
  const value=pointer.split("/").slice(1).reduce((node,keyPart)=>node?.[keyPart],catalog);
  assert.equal(typeof value,"string","Catalog entry must be a string: "+pointer);
  assert.notEqual(value.trim(),"","Catalog entry must not be blank: "+pointer);
  const templateStart=sourceBase+codePointLength(source.slice(0,match.index));
  outputOffset=appendMapped(parts,segments,outputOffset,escapeHtml(value),"catalog-key-substitution",{
   kind:"catalog-key",path:COPY_CATALOG,pointer,
   template:{path,range:{start:templateStart,end:templateStart+codePointLength(match[0])}}
  });
  cursor=match.index+match[0].length;
 }
 const trailing=source.slice(cursor);
 if(trailing) {
  const sourceStart=sourceBase+codePointLength(source.slice(0,cursor));
  outputOffset=appendMapped(parts,segments,outputOffset,trailing,"copy",{
   kind:"page",path,range:{start:sourceStart,end:sourceStart+codePointLength(trailing)}
  });
 }
 return {text:parts.join(""),segments};
}
function trimRendered(parts,segments) {
 const value=parts.join(""),trimmed=value.trim();
 const leadingUtf16=value.length-value.trimStart().length;
 const leading=codePointLength(value.slice(0,leadingUtf16));
 const end=leading+codePointLength(trimmed);
 const cropped=[];
 for(const segment of segments) {
  const start=Math.max(segment.output.start,leading),finish=Math.min(segment.output.end,end);
  if(finish<=start)continue;
  const deltaStart=start-segment.output.start,deltaEnd=segment.output.end-finish;
  const origin={...segment.origin};
  if(segment.transform==="copy"&&origin.range)
   origin.range={start:origin.range.start+deltaStart,end:origin.range.end-deltaEnd};
  cropped.push({...segment,output:{start:start-leading,end:finish-leading},origin});
 }
 return {text:trimmed,segments:cropped};
}
export function escapeHtml(value) {
 return value.replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"})[char]);
}
function header(fragment,r,routeIndex,catalog) {
 assert.ok(["ambientes","how","about"].includes(r.current),"Invalid menu selection");
 for(const k of ["brandHref","ambientesHref","howHref","aboutHref"])
  assert.match(r[k],/^(?:\/[^\s"'<>]*|\.\.\/[^\s"'<>]*|\.\/)$/,"Unsafe static link: "+k);
 const values={
  brandHref:r.brandHref,ambientesHref:r.ambientesHref,howHref:r.howHref,aboutHref:r.aboutHref,
  ambientesCurrent:r.current==="ambientes"?' aria-current="page"':"",
  howCurrent:r.current==="how"?' aria-current="page"':"",
  aboutCurrent:r.current==="about"?' aria-current="page"':"",
  whatsAppIconAriaHidden:r.whatsAppIconAriaHidden?' aria-hidden="true"':""
 };
 for(const [placeholder,pointer] of Object.entries(COPY_POINTERS)) {
  const value=pointer.split("/").slice(1).reduce((node,key)=>node?.[key],catalog);
  assert.equal(typeof value,"string","Catalog entry must be a string: "+pointer);
  assert.notEqual(value.trim(),"","Catalog entry must not be blank: "+pointer);
  values[placeholder]=escapeHtml(value);
 }
 assert.deepEqual([...new Set([...fragment.matchAll(/\{\{([^{}]+)\}\}/g)].map(m=>m[1]))].sort(),[...KEYS].sort());
 const parts=[],segments=[];let outputOffset=0,cursor=0;
 const routeConfigPointer=(key)=>"/routes/"+routeIndex+"/"+(key.endsWith("Current")?"current":key);
 for(const match of fragment.matchAll(/\{\{([^{}]+)\}\}/g)) {
  const key=match[1],literal=fragment.slice(cursor,match.index);
  if(literal) {
   const sourceStart=codePointLength(fragment.slice(0,cursor));
   outputOffset=appendMapped(parts,segments,outputOffset,literal,"copy",{
    kind:"shared-fragment",path:FRAGMENT,range:{start:sourceStart,end:sourceStart+codePointLength(literal)}
   });
  }
  const replacement=values[key];
  assert.equal(typeof replacement,"string","Placeholder has no resolved value: "+key);
  const placeholderStart=codePointLength(fragment.slice(0,match.index));
  const template={path:FRAGMENT,range:{start:placeholderStart,end:placeholderStart+codePointLength(match[0])}};
  if(COPY_POINTERS[key]) {
   outputOffset=appendMapped(parts,segments,outputOffset,replacement,"catalog-key-substitution",{
    kind:"catalog-key",path:COPY_CATALOG,pointer:COPY_POINTERS[key],template
   });
   cursor=match.index+match[0].length;
   continue;
  }
  const configOrigin={kind:"route-config",path:ROUTES,pointer:routeConfigPointer(key),template};
  const generatedRules={
   ambientesCurrent:"current-route-to-ambientes-aria-current",
   howCurrent:"current-route-to-how-aria-current",
   aboutCurrent:"current-route-to-about-aria-current",
   whatsAppIconAriaHidden:"true-config-flag-to-aria-hidden"
  };
  const generatedOrigin={kind:"generator-rule",rule:generatedRules[key],inputs:[{
   kind:"route-config",path:ROUTES,pointer:routeConfigPointer(key)
  }],template};
  const directConfigKey=["brandHref","ambientesHref","howHref","aboutHref"].includes(key);
  outputOffset=appendMapped(parts,segments,outputOffset,replacement,
   directConfigKey?"route-placeholder-substitution":"conditional-attribute-generation",
   directConfigKey?configOrigin:generatedOrigin);
  cursor=match.index+match[0].length;
 }
 const trailing=fragment.slice(cursor);
 if(trailing) {
  const sourceStart=codePointLength(fragment.slice(0,cursor));
  outputOffset=appendMapped(parts,segments,outputOffset,trailing,"copy",{
   kind:"shared-fragment",path:FRAGMENT,range:{start:sourceStart,end:sourceStart+codePointLength(trailing)}
  });
 }
 const result=trimRendered(parts,segments);
 assert.ok(!result.text.includes("{{"),"Unresolved placeholder");
 return result;
}
export async function projectPages() {
 const [routeText,fragment]=await Promise.all([
  readCanonical(ROUTES),readCanonical(FRAGMENT)
 ]);
 const catalog=require(join(ROOT,COPY_CATALOG));
 assert.equal(catalog?.schema,"M2DUIStringCatalog/1","Unsupported UI copy catalog schema");
 assert.equal(catalog?.locale,"pt-BR","This static header family requires pt-BR copy");
 const config=JSON.parse(routeText);
 assert.equal(config.schema,"M2DPrimaryHeaderRoutes/0.1");
 assert.equal(config.status,"BUILD_AUTHORITATIVE_ARC03C");
 assert.equal(config.template,FRAGMENT);
 const pagesToCompile=primaryPages(config.routes);
 assert.deepEqual(config.scope.doesNotInclude,["/viewer/","/config/","/admin.html","/access/","/access/manage.html"]);
 assert.equal(config.scope.mayOverwriteAuthoredPages,false);
 assert.equal(config.scope.mayModifyNetlifyBuild,true);
 const compilerSource=await readCanonical(COMPILER);
 const manifest={
  schema:"M2DARC03CPublishedPages/3",authority:"architecture/pages",
  sourceMap:{schema:SOURCE_MAP_SCHEMA,offsetUnit:"unicode-codepoints",
   generator:{path:COMPILER,gitBlobSha:gitBlobSha(compilerSource)}},
  copyCatalog:{path:COPY_CATALOG,gitBlobSha:gitBlobSha(await readCanonical(COPY_CATALOG)),schema:catalog.schema,locale:catalog.locale},
  fragment:{path:FRAGMENT,gitBlobSha:gitBlobSha(fragment)},
  routesConfig:{path:ROUTES,gitBlobSha:gitBlobSha(routeText)},pages:[]
 };
 const pages=[];
 for(let i=0;i<pagesToCompile.length;i++) {
  const p=pagesToCompile[i],source=await readCanonical(p.source);
  assert.equal(source.split(SLOT).length,2,"Exactly one header slot required in "+p.source);
  assert.ok(!headerHasClass(source,"site-header"),"Duplicate authorial header");
  assert.ok(!headerHasClass(source,"viewer-header"),"NAV-005 excluded");
  const renderedHeader=header(fragment,config.routes[i],i,catalog);
  const slotStart=source.indexOf(SLOT),slotEnd=slotStart+SLOT.length;
  const before=source.slice(0,slotStart),after=source.slice(slotEnd);
  const pageParts=[],pageSegments=[];let pageOffset=0;
  const renderedBefore=renderPageCopy(before,p.source,0,catalog);
  pageParts.push(renderedBefore.text);
  pageSegments.push(...renderedBefore.segments.map(segment=>({...segment,output:{
   start:segment.output.start+pageOffset,end:segment.output.end+pageOffset
  }})));
  pageOffset+=codePointLength(renderedBefore.text);
  const headerOffset=pageOffset;
  pageParts.push(renderedHeader.text);
  pageSegments.push(...renderedHeader.segments.map(segment=>({...segment,output:{
   start:segment.output.start+headerOffset,end:segment.output.end+headerOffset
  }})));
  pageOffset+=codePointLength(renderedHeader.text);
  const renderedAfter=renderPageCopy(after,p.source,codePointLength(source.slice(0,slotEnd)),catalog);
  pageParts.push(renderedAfter.text);
  pageSegments.push(...renderedAfter.segments.map(segment=>({...segment,output:{
   start:segment.output.start+pageOffset,end:segment.output.end+pageOffset
  }})));
  pageOffset+=codePointLength(renderedAfter.text);
  const html=pageParts.join("");
  assert.ok(!html.includes(SLOT)&&!html.includes("{{"),"Unresolved page");
  let mapCursor=0;
  for(const segment of pageSegments) {
   assert.equal(segment.output.start,mapCursor,"Source-map gap or overlap in "+p.output);
   assert.ok(segment.output.end>segment.output.start,"Empty source-map segment in "+p.output);
   mapCursor=segment.output.end;
  }
  assert.equal(mapCursor,codePointLength(html),"Source map must cover every output character in "+p.output);
  manifest.pages.push({route:p.route,source:p.source,output:p.output,
   sourceGitBlobSha:gitBlobSha(source),outputGitBlobSha:gitBlobSha(html),
   sourceMap:{segments:pageSegments}});
  pages.push({output:p.output,html,sourceMap:pageSegments});
 }
 const viewerSource=await readCanonical(VIEWER.source);
 assert.ok(headerHasClass(viewerSource,"viewer-header"),"Viewer must retain its independent header");
 assert.equal([...viewerSource.matchAll(/<header\b/gi)].length,1,"Viewer must have exactly one header");
 assert.ok(!headerHasClass(viewerSource,"site-header")&&!viewerSource.includes(SLOT),"Viewer must not use the primary header");
 const viewer=renderPageCopy(viewerSource,VIEWER.source,0,catalog);
 assert.ok(!viewer.text.includes("{{"),"Unresolved Viewer page copy");
 let viewerCursor=0;
 for(const segment of viewer.segments) {
  assert.equal(segment.output.start,viewerCursor,"Viewer source-map gap or overlap");
  assert.ok(segment.output.end>segment.output.start,"Empty Viewer source-map segment");
  viewerCursor=segment.output.end;
 }
 assert.equal(viewerCursor,codePointLength(viewer.text),"Viewer source map must cover its complete output");
 manifest.pages.push({route:VIEWER.route,source:VIEWER.source,output:VIEWER.output,
  sourceGitBlobSha:gitBlobSha(viewerSource),outputGitBlobSha:gitBlobSha(viewer.text),
  sourceMap:{segments:viewer.segments}});
 pages.push({output:VIEWER.output,html:viewer.text,sourceMap:viewer.segments});
 return {manifest,pages,text:JSON.stringify(manifest,null,2)+"\n"};
}
async function check(r) {
 assert.equal(await readCanonical(MANIFEST),r.text,
  "Generated manifest drift; run pages:sync and review changes");
 for(const p of r.pages)
  assert.equal(await readCanonical(p.output),p.html,
   "Generated HTML drift in "+p.output+"; edit architecture/pages and run pages:sync");
}
async function emit(r) {
 for(const p of r.pages) {
  const path=join(ROOT,p.output);
  await mkdir(dirname(path),{recursive:true});
  await writeFile(path,p.html,"utf8");
 }
 const path=join(ROOT,MANIFEST);
 await mkdir(dirname(path),{recursive:true});
 await writeFile(path,r.text,"utf8");
}
export async function run(mode) {
 assert.ok(["--check","--sync","--build"].includes(mode),"Invalid ARC-03C operation");
 const r=await projectPages();
 if(mode!=="--sync")await check(r);
 if(mode!=="--check")await emit(r);
 return {mode,pages:r.pages.length,authority:r.manifest.authority};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
 assert.equal(process.argv.length,3,"Choose --check, --sync or --build");
 run(process.argv[2]).then(r=>console.log("ARC03C_PAGE_GATE_PASS "+JSON.stringify(r)))
 .catch(e=>{console.error(e);process.exitCode=1;});
}
