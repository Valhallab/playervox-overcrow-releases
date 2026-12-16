# Path of Exile 2

Un widget PlayerVox OverCrow peut montrer les builds que le joueur a
enregistrés dans le planificateur de builds de Path of Exile 2, l’un d’eux
étape par étape, et les passifs que le joueur a pris. Cette page liste ce
que donne Path of Exile 2 ; la page [Événements de jeu](game-events.md)
explique ce que tous les jeux partagent : déclarer les fonctionnalités, la
confidentialité et les tests.

Chaque ligne est une fonctionnalité qu’un widget peut déclarer :

| Fonctionnalité | Ce que le widget reçoit |
| --- | --- |
| `poe2.builds` | Les builds du dossier des builds du jeu, et l’un d’eux prêt à afficher étape par étape : ses passifs avec les images du jeu, ses gemmes, ses conseils d’objets et les notes de l’auteur. L’ouverture de ce dossier, ou de la page web qu’un build indique, sur un clic. |
| `poe2.passives` | Les passifs pris, d’après le journal du jeu. |

D’où vient chacune :

| D’où ça vient | Fonctionnalités |
| --- | --- |
| Sur le PC du joueur : le dossier des builds du jeu. | `poe2.builds` |
| Sur le PC du joueur : le journal du jeu. | `poe2.passives` |
| En ligne : les noms et images des passifs, tirés de l’arbre des passifs officiel de Grinding Gear Games. | `poe2.builds` |
| En ligne : les noms et images des gemmes, tirés de l’export des fichiers du jeu par RePoE. | `poe2.builds` |

Voici la logique du suivi de build de
[`docs/content/examples/poe2-checklist`](../examples/poe2-checklist/) : le prochain
passif notable à prendre et combien sont pris.

<!-- source: docs/content/examples/poe2-checklist/logic.ts -->
```ts
gameEvents.poe2.subscribe({}, (update) => {
  if (!update.ok) return; // not declared or not granted
  const { features, info } = update.value;
  if (features.builds !== "available") {
    state.status = features.builds === "absent" ? "absent" : "unavailable";
    return;
  }
  const build = info.build;
  if (build === null) {
    state.status = "empty";
    return;
  }
  // The log mixes every character: a widget that keeps the player's own
  // corrections compares `allocations` too (see the guide).
  const taken = new Set(info.taken?.passives.map((passive) => passive.id));
  const named = build.steps.flatMap((step) => (step.passive === null ? [] : [step.passive]));
  state.name = build.name;
  state.total = named.length;
  state.taken = named.filter((passive) => taken.has(passive.id)).length;
  state.next = named.find((passive) => !taken.has(passive.id))?.name ?? "";
  state.status = "ready";
});
```

## Déclarer et suivre

Listez dans `permissions.gameEvents` les fonctionnalités Path of Exile 2
que le widget suit :

<!-- source: docs/content/examples/poe2-checklist/manifest.json -->
```json
  "permissions": {
    "gameEvents": ["poe2.builds", "poe2.passives"]
  }
```

Une version qui liste une fonctionnalité Path of Exile 2 exige la
fonctionnalité de catalogue `game-events-poe2`. Ce qui vaut pour tous les
jeux (chaque fonctionnalité une fois, l’accord du joueur, la fonctionnalité
de catalogue, les clés de permission de la revue) est dans
[Déclarer les fonctionnalités](game-events.md#déclarer-les-fonctionnalités).

`gameEvents.poe2.subscribe({ build }, listener)` donne une valeur aussitôt,
puis une nouvelle à chaque changement de ce que le widget suit. `build` est
facultatif : l’`id` d’un build de `info.builds.list`. Sans lui, ou quand ce
build n’est plus là, `info.build` est le premier de la liste. Pour montrer
un autre build, annulez l’abonnement et abonnez-vous de nouveau avec son
`id` : la valeur arrive aussitôt. Un widget a un abonnement à la fois ; un
autre échoue avec `busy`.

| Membre | Sens |
| --- | --- |
| `playing` | `true` tant que Path of Exile 2 de Steam est le jeu actif dans PlayerVox OverCrow. Le client autonome n’est pas reconnu : `playing` reste `false`. Ne faites jamais dépendre ce que le widget montre de ce membre. |
| `features` | Le statut de `builds` et de `passives`. |
| `info` | `builds`, `build` et `taken` : l’état de chaque fonctionnalité que le widget suit, `null` pour les autres et tant que rien n’est connu. |

Le statut d’une fonctionnalité est l’un de :

- `available` : PlayerVox OverCrow la lit sur ce PC.
- `absent` : le jeu, son dossier des builds ou son journal n’est pas trouvé
  sur ce PC. Le jeu crée le dossier des builds à son premier lancement.
- `unavailable` : trouvé mais illisible.
- `undeclared` : le manifeste ne la liste pas.

L’abonnement échoue avec `permission_denied` quand `gameEvents` ne liste
aucune fonctionnalité `poe2.*` ou que l’utilisateur ne l’a pas accordée. Les
formes complètes sont dans les
[formes de résultat](result-shapes.md#poe2events).

## Quand les données arrivent

- Les builds et les passifs sont lus que le jeu tourne ou non, tant qu’un
  widget les suit : le dossier des builds toutes les 5 secondes, le journal
  toutes les 2 secondes. Un build enregistré dans le planificateur du jeu
  arrive au widget quelques secondes plus tard.
- PlayerVox OverCrow lit le dossier des builds dans Documents (Windows) ou
  dans le préfixe Proton du jeu (Linux, Steam), et le journal du jeu dans sa
  bibliothèque Steam ou, sous Windows, dans le dossier par défaut du client
  autonome.
- Un joueur qui a le client autonome (hors Steam) ajoute lui-même le jeu
  dans PlayerVox OverCrow : Jeux, « Ajouter un jeu », puis l’exécutable du
  jeu. Les widgets montrent ensuite la même chose qu’avec Steam. Les passifs
  pris ne sont suivis que si ce client est dans son dossier par défaut ;
  ailleurs, les builds restent lus.
- Les noms, images et liens des passifs viennent de l’arbre des passifs
  officiel que Grinding Gear Games publie sur GitHub. PlayerVox OverCrow le
  télécharge à la première utilisation et regarde une fois par jour s’il y
  en a un nouveau. Tant qu’il ne l’a pas, `info.build.tree` vaut `pending`
  et `steps` est vide ; `unavailable` quand il ne peut pas l’obtenir. Le
  reste du build est là.
- Les noms et images des gemmes viennent de l’export des fichiers du jeu
  par RePoE (`repoe-fork.github.io`), vérifié une fois par jour. L’image
  d’une gemme arrive seule : `iconPending` vaut `true` en attendant.

## `info`

`info.builds` et `info.build` viennent avec `poe2.builds`, `info.taken`
avec `poe2.passives`.

### `info.builds`

`list` contient les builds par nom, au plus 64 ; `more`
compte les autres, et `unreadable` les fichiers de build que PlayerVox
OverCrow n’a pas pu lire. Chaque build a un `id` opaque, stable tant que son
fichier garde son nom, son `name` et son `author` tels qu’écrits, son
`ascendancy` et `updatedAt`, la dernière modification de son fichier. Le
widget ne reçoit jamais le nom ni le chemin du fichier.

`ascendancy` vaut `{ id, name, class, portrait, portraitPending }` :
`portrait` est une poignée de 96 px du visage du personnage, tirée de
l’arbre des passifs officiel, l’image de la classe quand l’arbre n’en a pas
pour l’ascendance.

### `info.build`

Le build prêt à afficher : les membres de la liste, puis :

| Membre | Sens |
| --- | --- |
| `description` | La description du build, en note (voir [Notes](#notes)). |
| `pageSite` | Le site de la page web du build, un nom d’hôte comme `builds.example`, ou `null` : voir [Ouvrir la page d’un build](#ouvrir-la-page-dun-build). |
| `tree` | `ready`, `pending` ou `unavailable` : voir [Quand les données arrivent](#quand-les-données-arrivent). |
| `points` | Les passifs distincts du build que l’arbre des passifs connaît. |
| `unknown` | Les passifs que l’arbre des passifs n’a plus (un vieux build), laissés hors de `steps`. |
| `truncated` | `true` quand une borne a laissé quelque chose de côté. |
| `steps` | Les passifs dans l’ordre où les prendre. |
| `gems` | Les gemmes de compétence avec leurs soutiens. |
| `slots` | Les conseils d’objets. |

Chaque étape vaut `{ passive, path }` : un passif nommé (notable, clé de
voûte, châsse de joyau ou notable d’ascendance) dans l’ordre du fichier, et
les petits passifs à prendre avant lui, dans l’ordre. Le `passive` de la
dernière étape vaut `null` : les petits passifs restants. Chaque passif
vaut :

| Membre | Sens |
| --- | --- |
| `id` | Son ID dans l’arbre des passifs, comme dans `info.taken`. |
| `name` | Son nom. |
| `kind` | `small`, `attribute`, `notable`, `keystone`, `jewel`, `ascendancy_small` ou `ascendancy_notable`. |
| `stats` | Ses effets, un par ligne, sans le balisage du jeu. |
| `note`, `levels`, `weaponSet` | La note de l’auteur, les niveaux où il le prend, et le jeu d’armes (0 à 2). |
| `icon` | Poignée de son image, à sa taille (34, 49 ou 68 px) ; `null` pour une châsse de joyau. |
| `frame` | `{ allocated, canAllocate, unallocated }` : les cadres du jeu pour son type. Dessinez le cadre à sa taille, l’icône centrée dessus. |

Chaque gemme vaut `{ id, name, hint, icon, iconPending, levels, note,
supports }`, ses soutiens de même sans `supports`. `name` est celui du
jeu, `null` pour une gemme que l’export n’a pas ; `hint` donne alors des
mots lus dans l’ID du jeu, jamais le vrai nom. Chaque conseil d’objet vaut
`{ slot, index, x, y, levels, unique, note }` : `slot` vaut `weapon`,
`offhand`, `helmet`, `body`, `gloves`, `boots`, `amulet`, `ring`, `belt`,
`flask`, `charm` ou `other`, et `unique` l’objet unique que l’auteur
suggère, par son nom.

La valeur d’un build reste sous 480 Kio environ : au-delà, les notes partent
d’abord, puis les effets des petits passifs, puis ceux de tous, et
`truncated` le dit.

#### Notes

Une note vaut `{ lines, truncated }` : des lignes de segments `{ text,
colour, bold, italic }`, le balisage du jeu devenu des styles. `colour` est
un nom (`red`, `orange`, `yellow`, `green`, `blue`, `indigo`, `violet`,
`black`, `white`, `grey`, `bronze`, `silver`, `gold`, `unique`), un
`{ r, g, b }` exact pour un `rgb(…)`, ou `null` pour la couleur du texte.

### `info.taken`

`{ passives, more }` : chaque passif pris plus de fois que remboursé, en
`{ id, allocations }`, trié par ID, au plus 2 048. Le journal ne
nomme pas le personnage : tous les personnages du PC sont mêlés.
`allocations` compte chaque fois que le journal montre le passif pris et ne
baisse jamais. Un widget qui laisse le joueur décocher un passif à la main
garde, dans son stockage, l’`allocations` vu alors ; s’il augmente, le
passif a été repris.

## Actions

### Ouvrir le dossier des builds

`gameEvents.poe2.openBuildsFolder()`, appelé pendant le traitement d’un
clic (un événement `activate` : aucune autre action de l’utilisateur
n’ouvre le dossier), fait ouvrir par PlayerVox OverCrow le dossier des
builds du jeu dans le gestionnaire de fichiers, pour que le joueur ajoute
ou partage un build.
Il exige `poe2.builds`. Il échoue avec `unavailable` tant que le dossier
n’est pas là, et avec `busy` pendant que le dossier ou la page d’un build
s’ouvre, ou pendant que PlayerVox OverCrow interroge l’utilisateur sur une
page de `links.open`. Le widget ne sait jamais où est le dossier.

### Ouvrir la page d’un build

Un fichier de build peut indiquer la page web dont il vient.
`info.build.pageSite` est alors le site de cette page, un nom d’hôte d’au
plus 64 octets ; il vaut `null` quand le fichier n’indique aucune page, ou
une page que PlayerVox OverCrow n’ouvre pas (tout sauf une adresse `https`
faite d’un nom d’hôte public et d’un chemin simple : ni port, ni requête,
ni fragment). Un build dont le lien porte une requête n’a pas de page :
`https://builds.example/planner?build=nova` donne `null`. Le widget ne
reçoit jamais l’adresse de la page.

`gameEvents.poe2.openBuildPage({ build, site })`, appelé pendant le
traitement d’un clic (un événement `activate` : aucune autre action de
l’utilisateur n’ouvre une page), fait ouvrir cette page par PlayerVox
OverCrow dans le navigateur de l’utilisateur, sans autre question. `build` est l’`id` du
build et `site` le `pageSite` que le widget affiche pour lui. Affichez
`pageSite` en entier là où l’utilisateur clique : c’est là que mène le
clic. Il exige `poe2.builds`. Il échoue avec :

- `stale_context` quand la page n’est plus sur `site` : le fichier a
  changé, et la valeur suivante porte le nouveau `pageSite` ;
- `unavailable` quand `build` n’est pas le build que montre
  l’abonnement, quand il n’a pas de page, ou quand aucun navigateur n’a pu
  ouvrir la page ;
- `busy` pendant qu’une page ou le dossier des builds s’ouvre, ou pendant
  que PlayerVox OverCrow interroge l’utilisateur sur une page de
  `links.open`.

PlayerVox OverCrow ne demande jamais la page lui-même : ni vérification, ni
aperçu, ni icône.

Pour la revue, un bouton qui ouvre une page nomme le site où il mène : le
relecteur vérifie que le widget affiche `pageSite`, en entier, sur le
contrôle dont le clic appelle `openBuildPage` ou juste à côté, et que rien
d’autre ne l’appelle.

## Noms et ID

- L’`id` d’un build est opaque : donnez-le à `gameEvents.poe2.subscribe`
  pour montrer ce build.
- L’`id` d’un passif est son ID dans l’arbre des passifs officiel, comme
  `strength89`.
- L’`id` d’une ascendance est celui du jeu, comme `Warrior1`.
- L’`id` d’une gemme est l’ID d’objet du jeu, comme
  `SupportGemFastForward`.
- Un nom tient sur une ligne, au plus 128 octets.

## Ce qui n’est pas donné

Le nom, la classe et le niveau du personnage, la discussion et les autres
joueurs du journal, la zone, les objets que porte le personnage, la carte
de l’arbre des passifs (`steps` donne un ordre, pas des positions), le nom
du fichier du build et l’adresse de sa page (seulement son site,
`pageSite`).

## Confidentialité

Les événements de jeu ne sont pas sensibles : un widget qui les suit peut
aussi utiliser le réseau. Voir
[la confidentialité des événements de jeu](game-events.md#confidentialité).

PlayerVox OverCrow lit le dossier des builds et le journal du jeu sur le PC
du joueur et n’en envoie rien. Il télécharge l’arbre des passifs depuis le
dépôt GitHub public de Grinding Gear Games, et les noms et images des
gemmes depuis l’export des fichiers du jeu par RePoE, sans aucun
identifiant. La discussion et les autres joueurs du journal n’atteignent
jamais un widget.

## Tests

Dans un [scénario](testing.md#scénarios), une étape `gameEvents` nomme
`poe2` et donne `features` et `info` (`builds`, `build`, `taken`) ; le jeu
n’a ni session, ni glossaire, ni événement. Voici le scénario du suivi de
build :

<!-- source: docs/content/examples/poe2-checklist/tests/build.scenario.json -->
```json
  "steps": [
    { "expect": { "state": "running", "text": ["No build saved yet"] } },
    { "gameEvents": { "poe2": {
      "info": {
        "builds": { "list": [{ "id": "0123456789abcdef0123456789abcdef", "name": "Nova Strike" }] },
        "build": {
          "id": "0123456789abcdef0123456789abcdef",
          "name": "Nova Strike",
          "tree": "ready",
          "points": 2,
          "steps": [
            { "passive": { "id": "nova12", "name": "Starfall Edge", "kind": "notable", "frame": {} }, "path": [] },
            { "passive": { "id": "aurora7", "name": "Aurora Ward", "kind": "notable", "frame": {} }, "path": [] }
          ]
        }
      }
    } } },
    { "expect": { "text": ["Nova Strike", "Next: Starfall Edge", "0 of 2 taken"] } },
    { "gameEvents": { "poe2": {
      "info": { "taken": { "passives": [{ "id": "nova12", "allocations": 1 }] } }
    } } },
    { "expect": { "text": ["Next: Aurora Ward", "1 of 2 taken"] } },
    { "gameEvents": { "poe2": {
      "features": { "builds": "absent" }
    } } },
    { "expect": { "text": ["No Path of Exile 2 builds on this computer"], "fault": "none" } }
  ]
```

Ce qui vaut pour tous les jeux (la fusion d’`info`, ce que le scénario
complète, la première valeur, les images, les vérifications et les tests
unitaires) est dans
[tester les événements de jeu](game-events.md#tests).

Avant la première étape, les fonctionnalités que le manifeste liste sont
`available` et rien n’est connu. Les images sont celles du scénario :
`"icon": "fixture:<nom>"`. Un clic qui ouvre le dossier des builds reçoit
sa réponse de `fixtures.calls` : `{ "value": null }`, ou
`{ "error": "unavailable" }`. Un clic qui ouvre la page d’un build aussi,
sous `gameEvents.poe2.openBuildPage` ; le scénario donne le `pageSite` du
build comme ses autres membres.

## Exemple et widgets de référence

[`docs/content/examples/poe2-checklist`](../examples/poe2-checklist/) est le projet
complet que cite cette page : il n’a besoin ni du réseau ni du stockage.

Les [widgets de référence](widgets.md) qui suivent Path of Exile 2 :

| Widget | Fonctionnalités |
| --- | --- |
| [Build](../../../widgets/poe2-build/) | `poe2.builds`, `poe2.passives` |
