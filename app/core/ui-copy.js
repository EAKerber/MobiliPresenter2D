/* ARC-13 LOC-003/004/006: canonical pt-BR catalog for shared UI. */
(function (root, factory) {
  "use strict";
  var catalog = factory();
  if (root) root.CASA_UI_COPY = catalog;
  if (typeof module === "object" && module.exports) module.exports = catalog;
})(typeof window !== "undefined" ? window : null, function () {
  "use strict";
  return Object.freeze({
    schema: "M2DUIStringCatalog/1",
    locale: "pt-BR",
    brand: Object.freeze({
      homeLinkAriaLabel: "Casa em Módulos, início",
      logoAlt: "Casa em Módulos"
    }),
    accessManagement: Object.freeze({
      empty: "Nenhum acesso registrado.",
      revoked: "Revogado",
      expired: "Expirado",
      redeemed: "Resgatado · expira {expires}",
      pending: "Pendente · expira {expires}",
      revoke: "Revogar",
      revokeFailed: "Não foi possível revogar agora. Tente novamente.",
      loadFailed: "Não foi possível carregar os acessos. Verifique a configuração do serviço.",
      signingIn: "Entrando…",
      loginFailed: "Não foi possível entrar. Confira seus dados e tente novamente.",
      sending: "Enviando…",
      sent: "Link enviado. Ele expira em três horas e só pode ser resgatado uma vez.",
      unavailable: "O envio ainda não está configurado neste ambiente.",
      sendFailed: "Não foi possível enviar o link. Verifique o email e tente novamente."
    }),
    accessConfirmation: Object.freeze({
      invalid: "Este link não contém um token válido. Solicite um novo acesso à equipe.",
      found: "Link encontrado. Confirme para resgatar o acesso.",
      validating: "Validando o acesso…",
      confirmed: "Acesso confirmado. Abrindo o configurador…",
      failed: "Não foi possível validar este link. Solicite um novo acesso à equipe."
    }),
    navigation: Object.freeze({
      menu: Object.freeze({
        open: "Abrir menu",
        close: "Fechar menu"
      }),
      primaryLabel: "Navegação principal",
      logout: "Sair",
      logoutFailure: "Não foi possível encerrar o acesso. Verifique a conexão e tente novamente.",
      privateMenu: Object.freeze({
        privatePages: "Páginas privadas",
        publicPages: "Páginas públicas",
        configurator: "Configurador",
        administration: "Administração",
        manageAccesses: "Gerenciar acessos"
      }),
      privateAccessState: Object.freeze({
        loading: "Verificando acesso…",
        lookupFailure: "Não foi possível verificar o acesso. Feche e abra o menu para tentar novamente.",
        anonymousAdminEntry: "Entrar na administração",
        denied: "Esta conta não tem acesso às páginas de gestão."
      }),
      environments: "Ambientes",
      howItWorks: "Como funciona",
      about: "Quem somos",
      contactAriaLabel: "Fale conosco pelo WhatsApp",
      contact: "Fale conosco"
    }),
    publicPages: Object.freeze({
      home: Object.freeze({
        description: "Móveis modulares pensados para a vida real.",
        title: "Casa em Módulos",
        introLabel: "Casa em Módulos",
        introWords: "Moderno, inteligente, inovador e econômico",
        moreInformationLabel: "Mais informações",
      }),
      about: Object.freeze({
        description: "Conheça a trajetória de Volmir e a experiência em produção moveleira que deu origem à Casa em Módulos.",
        title: "Quem somos | Casa em Módulos",
        productionExperienceLabel: "Experiência de produção",
      }),
      howItWorks: Object.freeze({
        description: "Entenda como os módulos são planejados, combinados, produzidos e entregues para o seu espaço.",
        title: "Como funciona | Casa em Módulos",
        studyAspects: "Aspectos analisados no estudo",
        receivingOptions: "Duas formas de receber os módulos",
        launchNotice: "Condição de lançamento e aviso sobre imagens",
        launchDuration: "Condição especial por três meses",
        images: Object.freeze({
          openingRoom: "Render ilustrativo de sala integrada à cozinha, em tons de madeira e luz acolhedora",
          moduleDimensions: "Ilustração conceitual de módulo inferior para pia e módulo aéreo, com cotas sem medidas numéricas",
          floorPlan: "Ilustração conceitual de uma planta com medidas e circulação analisadas",
          wallCabinet: "Render ilustrativo de módulo aéreo cinza com portas e nicho aberto",
          tallUnit: "Render ilustrativo de uma torre modular cinza alta",
          sinkBase: "Render ilustrativo de módulo inferior cinza com gavetas, portas, bancada e pia",
          twoDoorCabinet: "Render ilustrativo de um armário modular cinza de duas portas",
          moduleComposition: "Ilustração de um módulo individual conectado a uma composição com outros módulos",
          panels: "Ilustração de chapas concentradas em uma composição",
          platform: "Ilustração de diferentes composições conectadas a uma plataforma comum",
          repeatedModules: "Ilustração de módulos repetidos em uma sequência organizada",
          sheetCutting: "Ilustração de peças organizadas sobre uma chapa, com sobra visível",
          spaceStudy: "Ilustração de um espaço estudado antes de definir os módulos",
          inspection: "Ilustração de módulos acompanhados por uma lista de conferência",
          finishSamples: "Render conceitual de quatro amostras de acabamento em tons claros e madeirados",
          linearHandles: "Puxadores lineares em diferentes acabamentos: preto, dourado e cromado",
          knobHandles: "Render conceitual de puxadores tipo botão em preto, cromado, dourado e cobre",
          closingRoom: "Render ilustrativo de sala integrada à cozinha, com iluminação quente",
        }),
      }),
    }),
    home: Object.freeze({
      hero: Object.freeze({
        eyebrow: "Casa em Módulos",
        heading: Object.freeze({
          assemble: "Monte.",
          choose: "Escolha.",
          enjoy: "Aproveite."
        }),
        lead: "Móveis inteligentes, pensados para o seu espaço e para o seu orçamento.",
        description: "Um novo conceito em mobiliário que une projeto, fabricação e instalação em uma solução simples, prática e acessível.",
        artworkAlt: "Cozinha planejada com uma mão segurando um celular",
        aboutLink: "Saiba mais",
        video: Object.freeze({
          groupLabel: "Vídeo de apresentação no celular",
          playLabel: "Reproduzir o vídeo de apresentação"
        })
      }),
      benefits: Object.freeze({
        miniLabel: "Vantagens",
        stripLabel: "Vantagens Casa em Módulos"
      }),
      environments: Object.freeze({
        eyebrow: "Você escolhe o que precisa",
        heading: "A gente já sabe como fazer.",
        carousel: Object.freeze({
          previous: "Ambientes anteriores",
          page: "Página do carrossel",
          next: "Próximos ambientes"
        })
      }),
      story: Object.freeze({
        eyebrow: "Simples do início ao fim",
        heading: "Do seu espaço ao ambiente pronto.",
        description: "Escolha o ambiente, conheça os módulos e encontre uma solução que acompanha sua rotina.",
        action: "Encontre seu ambiente "
      }),
      footer: Object.freeze({
        environmentsLink: "Voltar aos ambientes ↑"
      })
    }),
    actions: Object.freeze({
      exploreEnvironments: "Conheça nossos ambientes"
    }),
    video: Object.freeze({
      presentationTitle: "Casa em Módulos — apresentação institucional",
      youtubeLink: "Assistir no YouTube ↗",
      fullscreen: Object.freeze({
        open: "Abrir vídeo em tela cheia",
        close: "Sair da tela cheia"
      })
    }),
    footer: Object.freeze({
      tagline: "Móveis modulares pensados para a vida real.",
      homeLink: "Voltar ao início ↑"
    }),
    configurator: Object.freeze({
      finishSwatches: Object.freeze({
        globalAria: "Aplicar {finish} ao conjunto",
        localAria: "Aplicar {finish} somente em {module}",
        selected: "Selecionada: {finish}.",
        localLegend: "Acabamento deste módulo",
        globalStatus: "Cor das frentes atualizada para o conjunto.",
        localStatus: "Acabamento aplicado somente ao módulo selecionado."
      }),
      selectionState: Object.freeze({
        eventControlled: "Controlado por um evento da configuração.",
        blocked: "Requer suporte incluído",
        included: "Incluído",
        excluded: "Não incluído"
      }),
      summary: Object.freeze({
        finishAddition: "acabamento +",
        handleAddition: "puxador rateado +",
        stoneAddition: "pedra de cooktop +",
        empty: "Nenhum módulo incluído.",
        note: "As cores podem ser globais ou escolhidas por módulo, conforme as opções publicadas. Pedra e serviços entram uma única vez no conjunto; cada ficha mostra somente o valor local do módulo.",
        modules: "Módulos",
        includedSuffix: " incluído(s).",
        globalColor: "Cor global",
        globalColorDetail: " aplicada aos módulos elegíveis.",
        globalHandle: "Puxador global",
        globalHandleDetail: " rateado nas frentes dos módulos incluídos.",
        cooktopStone: "Pedra cooktop",
        cooktopDetail: "Inclusa no Módulo 02.",
        globalImpact: "Impacto global aplicado uma única vez à composição."
      }),
      customStage: Object.freeze({
        description: "Escolha os itens desta etapa.",
        module: "Módulo",
        optional: "Item opcional",
        empty: "Inclua itens na administração para preencher esta etapa."
      }),
      controls: Object.freeze({
        handleHelp: "Escolha global; o total é distribuído pelas 14 frentes aplicáveis. A basculante não entra no rateio.",
        selectHandle: "Selecionar puxador {label}",
        handlePrice: "{description} · {perFront} por frente; {total} no conjunto completo.",
        selectStone: "Selecionar pedra {label}",
        stoneNoExtra: " · sem adicional.",
        lightingBlocked: "Inclua a lateral da geladeira e o aéreo da pia para habilitar a iluminação.",
        inspect: "Ver detalhes de {title}",
        include: "Incluir {title}"
      }),
      feedback: Object.freeze({
        supportAdded: "{names} incluído como suporte necessário.",
        supportRemoved: "{names} removido porque depende deste módulo.",
        detailOpened: "Ficha de {reference}, {title}, aberta.",
        detailClosed: "Detalhes do módulo fechados.",
        handlePending: "Puxador será definido depois.",
        applied: "{label} aplicado ao conjunto.",
        reset: "Recomeçar a configuração? Suas escolhas atuais serão removidas.",
        configurationUnavailable: "Não foi possível validar a configuração publicada. O configurador está temporariamente indisponível."
      }),
      navigation: Object.freeze({
        edit: "Editar {stage}",
        continue: "Continuar para {stage} →"
      }),
      valueState: Object.freeze({
        estimate: "Estimativa",
        title: "Valor do conjunto"
      }),
      moduleViews: Object.freeze({
        internal: "Vista interna",
        side: "Vista lateral",
        front: "Vista frontal",
        isometric: "Projeção isométrica",
        panelFront: "Elevação proporcional do painel estrutural; a espessura aparece como chamada separada.",
        countFront: "Número de frentes confirmado; as proporções internas são orientativas até a ficha técnica detalhada.",
        unconfirmedFront: "Envelope frontal proporcional; detalhamento interno ainda não está confirmado nesta base.",
        panelSide: "Perfil A × E; a espessura é ampliada somente quando necessário para leitura.",
        sideNote: "Leitura proporcional de profundidade e altura nominais.",
        region: "Visualizações do módulo",
        heading: "Visualizações",
        intro: "Navegue pelo foco do módulo e pelas vistas orientativas.",
        pages: "Páginas de visualização",
        focus: "Foco no módulo",
        focusShort: "Foco",
        focusNote: "Visual isolado da peça selecionada na cena.",
        frontShort: "Frontal",
        sideShort: "Lateral",
        internalShort: "Interna",
        internalNote: "Vãos internos confirmados; não equivalem ao envelope externo do módulo.",
        isoShort: "Isométrica",
        panelIso: "Painel estrutural em proporção; espessura ampliada somente para leitura.",
        isoNote: "Projeção isométrica orientativa das cotas nominais.",
        expand: "Expandir visualizações",
        collapse: "Recolher visualizações",
        show: "Mostrar",
        hide: "Recolher",
        frontConfirmed: "Vãos internos confirmados: {spans} mm; envelope externo: {width} mm.",
        showLabel: "Mostrar {label}",
        previous: "Anterior: {label}",
        next: "Próxima: {label}",
        showPage: "Mostrar {label}, página {index} de {count}"
      }),
      moduleDetail: Object.freeze({
        emptyScene: "Selecione um módulo na cena para abrir sua ficha.",
        selected: "Ficha selecionada: {title}",
        close: "Fechar detalhes do módulo",
        priceLabel: "Valor atual na simulação",
        panelPrice: "Valor local do painel. Pedra e serviços aparecem uma única vez no resumo.",
        modulePrice: "Valor local do módulo. Pedra e serviços aparecem uma única vez no resumo.",
        priceBreakdown: Object.freeze({
          module: "Módulo",
          base: "Valor-base do módulo.",
          finish: "Acabamento",
          finishDetail: "{label} · adicional percentual do módulo.",
          handle: "Puxador",
          allocation: "Cota de {count} frentes: {amounts}.",
          noFronts: "Sem frentes aplicáveis.",
          stone: "Pedra cooktop",
          stoneDetail: "Obrigatória neste módulo."
        }),
        pending: "Em configuração",
        pendingDescription: "O valor aparece quando a tabela de trabalho estiver completa.",
        fronts: "Frentes",
        cabinetry: "Caixaria",
        nominalDimensions: "Medidas nominais",
        highlights: "Destaques",
        includedComponents: "Componentes inclusos",
        requirementUnavailable: "Indisponível enquanto o módulo estrutural necessário estiver fora da composição.",
        select: "Selecionar",
        selectedLabel: "Selecionado",
        selectAria: "Selecionar {label}",
        deselectAria: "Desselecionar {label}",
        openPrevious: "Abrir módulo anterior: {title}",
        openNext: "Abrir módulo próximo: {title}",
        previousTitle: "Módulo anterior: {reference}",
        nextTitle: "Módulo próximo: {reference}"
      }),
      stageNavigation: Object.freeze({ compactLabels: Object.freeze({ modules: "Módulos", finishes: "Acab.", services: "Serv.", summary: "Resumo" }) }),
      miniScene: Object.freeze({
        viewerLabel: "Visualização da cozinha",
        controlsLabel: "Controles da mini-cena",
        pin: Object.freeze({ pin: "Fixar cena", release: "Liberar cena" }),
        transparency: "Alternar transparência",
        resize: Object.freeze({ ariaLabel: "Alterar tamanho da mini-cena", title: "Alterar tamanho" }),
        status: Object.freeze({
          pinned: "Cena fixada para contexto durante a configuração.",
          released: "Cena liberada para o fluxo normal.",
          launcherPinned: "Mini-cena fixada para contexto durante a configuração.",
          available: "Mini-cena disponível abaixo das etapas. Selecione um módulo diretamente na cena.",
          transparencyEnabled: "Mini-cena com transparência ativada.",
          opaque: "Mini-cena opaca.",
          size: Object.freeze({ small: "Mini-cena pequena.", medium: "Mini-cena média.", large: "Mini-cena grande." })
        })
      })
    }),
    admin: Object.freeze({
      authentication: Object.freeze({
        restrictedEyebrow: "Acesso restrito",
        loginHeading: "Painel administrativo",
        loginIntro: "Entre com uma conta administrativa convidada para editar as etapas e os itens disponíveis no configurador.",
        emailLabel: "E-mail",
        passwordLabel: "Senha",
        showPassword: "Mostrar senha",
        hidePassword: "Ocultar senha",
        showPasswordAction: "Mostrar",
        hidePasswordAction: "Ocultar",
        submitLogin: "Entrar",
        requestRecovery: "Esqueci minha senha",
        newPasswordLabel: "Nova senha",
        savePassword: "Salvar senha",
        deniedHeading: "Esta conta não é administradora",
        deniedIntroBefore: "Peça a um responsável para adicionar o papel ",
        deniedIntroAfter: " à sua conta no Netlify Identity.",
        inviteTitle: "Defina uma senha para concluir o convite de administrador.",
        recoveryTitle: "Defina uma nova senha para acessar a administração.",
        acceptInvite: "Aceitar convite",
        updatePassword: "Atualizar senha",
        loginProgress: "Entrando…",
        loginFallback: "Não foi possível entrar. Confira os dados e tente novamente.",
        missingEmail: "Informe seu e-mail para receber o link de recuperação.",
        recoverySuccess: "Se a conta existir, você receberá um link para redefinir a senha.",
        recoveryFallback: "Não foi possível solicitar a recuperação.",
        updatePasswordFallback: "Não foi possível atualizar a senha.",
        accessInitializationFallback: "Não foi possível concluir o acesso."
      }),
      shell: Object.freeze({
        documentTitle: "Administração — Casa em Módulos",
        header: Object.freeze({
          pageName: "Administração",
          menuLabel: "Menu do site",
          userFallback: "Administrador"
        }),
        eyebrow: "Configurador público",
        heading: "Administração do catálogo",
        intro: "Configure etapas, conteúdo dos objetos, acabamentos e valores publicados.",
        tablistLabel: "Áreas de administração",
        tabs: Object.freeze({
          stages: "Etapas",
          objects: "Dados dos objetos",
          finishes: "Cores e acabamentos",
          rules: "Dependências e eventos",
          pricing: "Preços"
        }),
        objectPager: Object.freeze({
          previous: "← Anterior",
          label: "Objeto",
          next: "Próximo →"
        }),
        objectTablistLabel: "Dados do objeto",
        objectTabs: Object.freeze({
          content: "Conteúdo",
          assets: "Imagens e máscaras"
        })
      }),
      loadState: Object.freeze({
        revisionPending: "Versão —",
        revisionLabel: "Versão {revision} · editor hierárquico",
        configurationNotPublished: "A API de configuração ainda não foi publicada.",
        configurationLoadFailure: "Não foi possível carregar a configuração.",
        adminDataLoadFallback: "Falha ao carregar os dados administrativos.",
        bootstrapFailures: Object.freeze({
          network: "Não foi possível conectar à administração. Tente novamente.",
          unauthorized: "Sessão ainda não confirmada. Verifique o acesso e tente novamente.",
          forbidden: "Sua conta não tem permissão administrativa.",
          unavailable: "Não foi possível carregar os dados administrativos. Tente novamente.",
          invalid: "Os dados administrativos recebidos são inválidos."
        }),
        retryLoad: "Tentar novamente",
        handlesRepairNeeded: "Puxadores ainda não está atribuído no v3 publicado. Persista Puxadores no v3 antes da futura publicação hierárquica.",
        version5Loaded: "Configuração v5 carregada. A hierarquia e os preços tipados podem ser publicados com validação.",
        hierarchyDraftLoaded: "Hierarquia carregada. Alterações estruturais permanecem em rascunho até a publicação hierárquica ser habilitada."
      }),
      initialState: Object.freeze({
        entityVisibility: "Iniciar visível no configurador",
        entityVisibilityAriaLabel: "{item}: visível inicialmente no configurador",
        viewerVisibility: "Iniciar visível no viewer",
        viewerVisibilityAriaLabel: "{item}: visível inicialmente no viewer",
        serviceActive: "Iniciar ativo",
        serviceActiveAriaLabel: "{item}: ativo inicialmente"
      }),
      finishes: Object.freeze({
        customerAvailability: "Disponível para clientes",
        customerAvailabilityAriaLabel: "{finish}: disponível para clientes",
        scopeLabel: "Aplicação",
        scopeAriaLabel: "{finish}: aplicação",
        scopeOptions: Object.freeze({ global: "Global · conjunto todo", local: "Local · módulo individual" }),
        globalAvailabilityPolicy: "Mantenha pelo menos um acabamento global disponível para clientes.",
        moduleOptionsAriaLabel: "Módulos que aceitam {finish}",
        moduleAvailabilityAriaLabel: "{finish}: disponível para o módulo {module}",
        localAssociationPolicy: "Mantenha este acabamento associado a pelo menos um módulo."
      }),
      stages: Object.freeze({
        availabilityActive: "Ativa",
        availabilityInactive: "Inativa",
        availabilityAriaLabel: "Ativar etapa {stage}",
        requiredAvailabilityPolicy: "Etapa obrigatória: não pode ser desativada nem removida.",
        emptyAvailabilityPolicy: "Adicione pelo menos um item antes de ativar esta etapa."
      }),
      hierarchyEditor: Object.freeze({
        stagePanelNote: "Arraste os itens entre etapas. Itens sem etapa aparecem na lista de disponíveis. Etapas de módulos e resumo são essenciais.",
        newStageTypeLabel: "Tipo da nova etapa",
        newStageTypes: Object.freeze({ custom: "Personalizada", finishes: "Acabamentos", services: "Serviços" }),
        addStage: "Adicionar etapa",
        newStagePrompt: "Nome da nova etapa",
        newSectionPrompt: "Nome da nova seção",
        newGroupPrompt: "Nome do novo grupo",
        stageLimitValidation: "O limite é {limit} etapas.",
        moveUpAriaLabel: "Mover {item} para cima",
        moveDownAriaLabel: "Mover {item} para baixo",
        choiceOptionsSummary: "Opções do item · {count} disponível(is)",
        choiceOptionsNote: "Estas são opções do item, não itens hierárquicos independentes. Disponibilidade e dados comerciais continuam nas abas próprias.",
        choiceAvailable: "Disponível",
        choiceUnavailable: "Indisponível",
        moveItemLabel: "Mover para",
        newSection: "Nova seção",
        removeItem: "Retirar",
        sectionName: "Seção",
        componentLabel: "Componente",
        moveSectionToGroup: "Mover seção para grupo",
        moveSectionToNewGroup: "Mover para novo grupo",
        mergeSection: "Remover seção e unir",
        groupName: "Grupo",
        groupWidth: "Largura",
        groupColumnOptions: Object.freeze({ one: "1 coluna", two: "2 colunas" }),
        mergeGroup: "Remover grupo e unir conteúdo",
        availableItemsAriaLabel: "Itens do catálogo sem seção",
        availableItemsHeading: "Itens disponíveis",
        availableItemsHint: "Itens pertencem a seções explícitas. Escolha uma seção compatível ou crie a estrutura inicial de uma etapa vazia.",
        emptyStageDestination: "criar grupo/seção inicial",
        addItem: "Adicionar",
        allItemsPlaced: "Todos os itens compatíveis já pertencem a uma seção.",
        stageNameLabel: "Nome da etapa",
        stageNameAriaLabel: "Nome da etapa {stage}",
        removeStage: "Remover etapa",
        emptyStageHint: "Etapa vazia. Adicione um item disponível para criar o primeiro grupo e seção."
      }),
      rules: Object.freeze({
        dependenciesHeading: "Regras de dependência",
        dependenciesHint: "Um objeto pode exigir outros módulos ou itens visíveis para ser habilitado.",
        addDependency: "Adicionar dependência",
        dependencyItemHeading: "Item dependente",
        dependencyEntityLabel: "Este item",
        dependencyRequirementsLabel: "Requer todos estes itens",
        removeDependency: "Remover dependência",
        eventsHeading: "Eventos de configuração",
        eventsHint: "Altere dimensões ou ative/desative um módulo ou serviço quando outro item for ligado ou desligado.",
        addEvent: "Adicionar evento",
        eventHeadings: Object.freeze({ legacyDepth: "Ajuste legado de profundidade", stateChange: "Ativar ou desativar item", dimension: "Ajuste de dimensão" }),
        eventActionLabel: "Ação",
        eventActions: Object.freeze({ setDimension: "Alterar dimensão de módulo", setEnabled: "Ativar ou desativar módulo ou serviço", setDepth: "Profundidade fixa" }),
        eventTriggerLabel: "Quando este item",
        eventConditionLabel: "Estiver",
        eventConditions: Object.freeze({ enabled: "Ativado", disabled: "Desativado" }),
        eventTargetLabel: "Aplicar a",
        eventStateLabel: "Definir estado",
        eventStates: Object.freeze({ enabled: "Ativado", disabled: "Desativado" }),
        eventModuleLabel: "Aplicar ao módulo",
        eventDimensionLabel: "Dimensão",
        eventDimensions: Object.freeze({ width: "Largura", height: "Altura", depth: "Profundidade" }),
        eventValueMmLabel: "Valor em mm",
        legacyDepthTargetLabel: "Aplicar ao {target} · Profundidade em mm",
        removeEvent: "Remover evento"
      }),
      nominalDimensions: Object.freeze({
        legend: "Medidas nominais (mm)",
        note: "Atualiza as cotas e vistas técnicas; não altera a geometria da cena.",
        axisLabels: Object.freeze({ width: "Largura", height: "Altura", depth: "Profundidade" }),
        axisAriaLabel: "{module}: {axis} nominal em milímetros",
        invalidValueMessage: "Informe uma medida nominal entre 1 e 5.000 mm, com até uma casa decimal."
      }),
      objectAssets: Object.freeze({
        heading: "{item} · arquivos da cena",
        fields: Object.freeze({
          sceneImage: "Imagem da cena",
          detailImage: "Imagem dos detalhes",
          finishMask: "Máscara de acabamento"
        }),
        defaultSelection: "Usar o padrão / sem máscara",
        previewAlt: "{asset} · {item}",
        previewUnavailable: "Prévia indisponível",
        emptyPreview: "Sem máscara · usar o recorte padrão",
        sceneEntityPolicy: "A lista contém apenas arquivos já presentes na cena. O painel não carrega arquivos novos nem permite caminhos externos.",
        nonSceneEntityPolicy: "Este item não possui camada visual própria na cena. Configure cores e texturas na biblioteca de materiais."
      }),
      objectContentFields: Object.freeze({
        publicName: "Nome público",
        description: "Descrição",
        benefitsPerLine: "Destaques (um por linha)",
        componentsPerLine: "Componentes (um por linha)",
        requirementsPerLine: "Requisitos (um por linha)"
      }),
      pagination: Object.freeze({
        previous: "← Anterior",
        next: "Próxima →"
      }),
      materials: Object.freeze({
        name: "Nome",
        groupName: "Nome da opção",
        kindLabel: "Tipo de material",
        kindOptions: Object.freeze({ solidColor: "Cor sólida", texture: "Textura" }),
        textureAssetLabel: "Textura (arquivo existente)",
        onlyColor: "Somente cor",
        texturePreviewAlt: "Textura de {material}",
        validForSummary: "Válido para…",
        removeMaterial: "Remover material",
        validOptionsSuffix: "opções válidas",
        frontTarget: "Frentes",
        stoneTarget: "Pedra e rodapé",
        handleTargetPrefix: "Puxador",
        handleAvailabilityNote: "Definir depois não é um puxador e não recebe materiais.",
        handleMaterialsHeading: "Cores e materiais deste puxador",
        handleMaterialsEmptyState: "Nenhum material associado. Configure a lista na aba Cores e acabamentos.",
        initialHandleLabel: "Puxador selecionado inicialmente",
        defineLater: "Definir depois",
        stoneAvailabilityHeading: "Pedras e texturas disponíveis para bancada e rodapé",
        frontMaterialsLabel: "Materiais válidos para frentes",
        initialColorLabel: "Cor selecionada inicialmente",
        initialStoneLabel: "Pedra selecionada inicialmente",
        baseboardAvailabilityNote: "A disponibilidade do serviço de rodapé é controlada separadamente na etapa; pedra e rodapé compartilham o material escolhido.",
        lastMaterialValidation: "Mantenha pelo menos um material nesta opção.",
        lastHandleAvailabilityValidation: "Mantenha pelo menos um puxador disponível.",
        availableCountSuffix: "disponível(is)",
        selectedCountSuffix: "selecionado(s)",
        createPrompt: "Nome da nova cor ou textura",
        createDefault: "Novo material",
        baseColor: "Cor base",
        noColor: "Sem cor/tinta base",
        colorDisabledReason: "Cor base indisponível enquanto “Sem cor/tinta base” estiver marcado.",
        noColorDisabledReason: "Sem cor/tinta base está disponível apenas para materiais do tipo Textura.",
        librarySection: Object.freeze({
          heading: "Biblioteca de cores e texturas",
          guidance: "A mesma biblioteca pode abastecer frentes, pedras e modelos de puxador.",
          addMaterial: "Adicionar material",
          availabilityHeading: "Opções e disponibilidade por acabamento",
          availabilityGuidance: "Configure separadamente pedras e materiais de cada puxador. Pedra e rodapé compartilham a escolha; a disponibilidade do serviço de rodapé continua independente.",
          finishAvailabilityHeading: "Disponibilidade das cores de MDF",
          finishAvailabilityGuidance: "Ative as cores para clientes e escolha se cada uma vale para o conjunto todo ou para módulos específicos."
        })
      }),
      pricing: Object.freeze({
        editor: Object.freeze({
          roleLabels: Object.freeze({
            itemBase: "Valores de módulos e acessórios",
            handleChoiceTotal: "Puxadores",
            frontFinishAdjustment: "Adicional por acabamento",
            localAdjustment: "Adicionais locais",
            globalAdjustment: "Adicionais globais"
          }),
          publishedValuesNotice: "Os valores publicados são estimativas para clientes. Custos, margens e dados de fornecedores não entram neste painel.",
          typeLabels: Object.freeze({
            amount: "Valor fixo",
            percentage: "Percentual"
          }),
          basisLabels: Object.freeze({
            "eligible-module-base": "Base: valor base de cada módulo elegível"
          }),
          typeAriaLabel: "Tipo de preço: {label}",
          valueAriaLabel: "Valor de {label}",
          invalidAmountValue: "Informe um valor entre R$ 0,00 e R$ 1.000.000,00, com até duas casas decimais.",
          invalidPercentageValue: "Informe um percentual entre 0,00% e 100,00%, com até duas casas decimais.",
          typeChangedResetNotice: "Tipo de preço alterado. O valor foi zerado para evitar conversão implícita entre R$ e %."
        }),
        viewerBasePricePublication: Object.freeze({
          title: "Exibição pública no Viewer",
          label: "Mostrar preços base no Viewer",
          requiresV5: "Esta opção exige uma configuração V5 publicada.",
          explanation: "Inicialmente desativado. Somente os valores base válidos dos módulos publicados e visíveis serão exibidos; não inclui opções e serviços. Alterar esta opção não publica nada até clicar em Publicar configuração.",
          enabledDraft: "Exibição de preços base ativada apenas no rascunho. Clique em Publicar configuração para autorizar valores públicos.",
          disabledDraft: "Exibição de preços base desativada apenas no rascunho. Clique em Publicar configuração para retirar valores da API pública."
        })
      }),
      publication: Object.freeze({
        actions: Object.freeze({
          persistHandles: "Persistir Puxadores no v3",
          publishConfiguration: "Publicar configuração"
        }),
        handlesConfirmation: "Há alterações locais no painel. Esta operação publicará somente Puxadores no schema v3 e recarregará o painel; outras alterações locais não serão publicadas. Continuar?",
        handlesCancelled: "Persistência de Puxadores cancelada; nenhuma alteração foi publicada.",
        handlesRechecking: "Relendo a configuração publicada antes de persistir Puxadores…",
        handlesReloadBeforeRetry: "A configuração mudou desde que o painel foi aberto. O painel foi recarregado; revise o estado antes de tentar novamente.",
        handlesPlanFallback: "Não foi possível preparar a atribuição de Puxadores.",
        handlesAlreadyPersisted: "Puxadores já está persistido em Acabamentos.",
        handlesDeltaFallback: "A alteração proposta não é exclusivamente a atribuição de Puxadores.",
        handlesPersisting: "Persistindo apenas Puxadores em Acabamentos no schema v3…",
        handlesForbidden: "Sua sessão não tem permissão para persistir Puxadores.",
        handlesConflict: "A configuração mudou durante a gravação. Recarregue o painel antes de tentar novamente.",
        handlesWriteFallback: "A API recusou a gravação isolada de Puxadores.",
        handlesWriteMismatch: "A resposta da gravação não corresponde ao candidato v3 esperado.",
        handlesReadbackFailed: "Puxadores foi gravado, mas a releitura de confirmação falhou.",
        handlesReadbackMismatch: "A releitura não corresponde exatamente ao v3 esperado após persistir Puxadores.",
        handlesPersistedWithDraft: "Puxadores foi persistido em Acabamentos no v3 publicado. O painel foi recarregado a partir do publicado; outras alterações locais não foram enviadas.",
        handlesPersisted: "Puxadores foi persistido em Acabamentos no v3 publicado. A publicação hierárquica v5 continua bloqueada.",
        handlesFailureFallback: "Falha ao persistir Puxadores.",
        publishedSettingsNotLoaded: "A configuração publicada ainda não foi carregada.",
        handlesRequireV3: "A persistência isolada de Puxadores é exclusiva do v3.",
        configurationReadFailed: "Não foi possível reler a configuração publicada.",
        hierarchyRevisionMismatch: "O rascunho não corresponde à revisão publicada. Recarregue antes de salvar.",
        hierarchyPublishing: "Publicando configuração hierárquica v5…",
        publishForbidden: "Sua sessão não tem permissão para publicar esta configuração.",
        publishConflict: "A configuração mudou em outra sessão. Recarregue o painel antes de salvar.",
        hierarchyPublishFallback: "A API recusou a publicação v5.",
        hierarchyWriteMismatch: "A resposta de publicação v5 não corresponde ao documento esperado.",
        hierarchyReadbackFailed: "A publicação v5 foi aceita, mas a releitura de confirmação falhou.",
        hierarchyReadbackMismatch: "A releitura v5 não corresponde à revisão publicada; nenhuma confirmação foi assumida.",
        hierarchyPublished: "Configuração v5 publicada e verificada por releitura.",
        incompatibleSchema: "O schema publicado não é compatível com este editor.",
        hierarchyDraftBlocked: "A hierarquia foi alterada. Este rascunho não será achatado no schema publicado; publique a hierarquia apenas no checkpoint autenticado.",
        pricePublicationBlocked: "Este tipo de preço exige a futura publicação consolidada. Nenhuma configuração foi publicada; use Percentual para manter compatibilidade com o schema atual.",
        hierarchyProjectionFallback: "A hierarquia não pode ser publicada com segurança.",
        compatiblePublishing: "Publicando configuração compatível…",
        hierarchyCheckpointBlocked: "A API bloqueou uma publicação hierárquica antes do checkpoint autorizado.",
        compatiblePayloadRejected: "A configuração não foi aceita. Confira nomes e itens selecionados.",
        compatiblePublished: "Configuração compatível publicada. A hierarquia estrutural continua protegida contra publicação prematura.",
        publicationOutcomeUnknown: "Não foi possível confirmar a publicação. Recarregue os dados antes de tentar novamente.",
        publicationFailureFallback: "Falha ao publicar a configuração."
      })
    }),
    comparison: Object.freeze({
      labels: Object.freeze({
        adaptation: "Adaptação",
        quality: "Qualidade",
        personalization: "Personalização",
        cost: "Custo",
        stagedPurchase: "Compra por etapas",
        production: "Produção"
      }),
      cards: Object.freeze({
        readyMade: "Móveis prontos",
        traditional: "Planejados tradicionais",
        modular: "Casa em Módulos"
      }),
      details: Object.freeze({
        readyMade: Object.freeze({
          adaptation: "Dimensões e configurações da linha.",
          quality: "Varia conforme o produto e o fabricante.",
          personalization: "Opções oferecidas pela linha.",
          cost: "Varia conforme produto e configuração.",
          stagedPurchase: "Depende da linha e da disponibilidade.",
          production: "Produção da linha do fabricante."
        }),
        traditional: Object.freeze({
          adaptation: "Projeto definido para o ambiente.",
          quality: "Definida por materiais, projeto e execução.",
          personalization: "Definida durante o projeto.",
          cost: "Varia conforme projeto, materiais e serviço.",
          stagedPurchase: "Definida com o prestador.",
          production: "Produção conforme o projeto."
        }),
        modular: Object.freeze({
          adaptation: "Combinação de módulos estudados para o empreendimento.",
          quality: "Padrão de marcenaria conforme especificações do projeto.",
          personalization: "Combinações de módulos, acabamentos e acessórios disponíveis.",
          cost: "Busca valores acessíveis por eficiência e escala.",
          stagedPurchase: "Possibilidade prevista no modelo, conforme regras comerciais.",
          production: "Organizada a partir de uma plataforma modular por empreendimento."
        })
      })
    }),
    technicalDrawings: Object.freeze({
      side: "Vista lateral",
      front: "Vista frontal",
      isometric: "Projeção isométrica orientativa",
      amplification: ". A espessura foi ampliada apenas para legibilidade.",
      elevationAria: "{view}: {axis} {width} milímetros por A {height} milímetros{ending}",
      isometricAria: "{prefix}: {axis} {width} milímetros, A {height} milímetros e {depthAxis} {depth} milímetros{ending}",
      internalAria: "Vista interna frontal: {segments}.",
      internalSegment: "{label} {size} milímetros"
    }),
    viewer: Object.freeze({
      shell: Object.freeze({
        description: "Conheça os módulos da cozinha Casa em Módulos.",
        title: "Cozinha modular | Casa em Módulos",
        brandLink: "Casa em Módulos — início",
        back: "← Ambientes",
        navigationLabel: "Navegação pública",
        eyebrow: "Conheça os módulos",
        heading: "Cozinha Casa em Módulos",
        instruction: "Selecione uma peça na cena para ver suas informações, vistas e detalhes."
      }),
      overview: Object.freeze({ kicker: "{category} · Módulo {number}", basePrice: "Valor base do módulo" }),
      sections: Object.freeze({
        viewsTitle: "Vistas técnicas", viewsDescription: "Desenhos orientativos a partir das dimensões disponíveis.",
        detailsTitle: "Detalhes do módulo", detailsDescription: "Informações organizadas para consulta rápida."
      }),
      technical: Object.freeze({
        isometric: "Projeção isométrica", side: "Vista lateral", front: "Vista frontal",
        frontsConfirmed: "Número de frentes confirmado; proporções internas orientativas.",
        nominalDrawing: "Desenho proporcional · cotas nominais.", internal: "Vista interna",
        internalDescription: "Vãos internos confirmados; medidas não representam o envelope externo.",
        internalAria: "Vista interna frontal com segmentos confirmados: {segments}.",
        internalSegment: "{label}, {size} milímetros", focus: "Detalhe do módulo",
        focusUnavailable: "Recorte do módulo indisponível.", focusAria: "Recorte isolado de {title}",
        focusDescription: "Recorte do módulo selecionado na cena."
      }),
      detailHeadings: Object.freeze({
        components: "Componentes",
        requirements: "Requisitos"
      }),
      state: Object.freeze({
        javascriptRequired: "Ative o JavaScript para visualizar os módulos e suas vistas técnicas.",
        empty: "Nenhum módulo está visível no viewer neste momento.",
        loading: "Carregando informações publicadas…",
        unavailable: "Informações temporariamente indisponíveis. Tente novamente mais tarde."
      }),
      views: Object.freeze({
        show: "Mostrar vista {index}",
        previous: "Vista anterior",
        counter: "{current} / {total}",
        next: "Próxima vista"
      }),
      scene: Object.freeze({
        selected: "Selecionado: {number} · {title}",
        heading: "Cena interativa",
        instruction: "Clique em um módulo ou use ←/→ e as teclas 1–7.",
        accessibleInstruction: "Cena da cozinha. Use as setas para percorrer os módulos ou as teclas de 1 a 7 para selecionar pelo número.",
        imageAlt: "Composição da cozinha Casa em Módulos",
        hotspotsLabel: "Módulos selecionáveis na cena",
        fallbackStatus: "Imagem indisponível",
        fallbackDescription: "A composição completa da cozinha não pôde ser exibida.",
        fallbackAccessibleLabel: "Cena da cozinha indisponível. A composição completa não pôde ser exibida."
      })
    }),
    theme: Object.freeze({
      mode: Object.freeze({
        auto: Object.freeze({ full: "Automático", short: "Auto" }),
        light: "Claro",
        dark: "Escuro"
      }),
      toggle: Object.freeze({
        ariaLabel: "Tema atual: {current}. Ativar {next}.",
        title: "Tema: {current} (próximo: {next})"
      })
    })
  });
});
