# Événements de jeu

Un widget PlayerVox OverCrow peut suivre ce qui se passe dans un jeu : dans
Warframe, la mission où se trouve le joueur, la vague, l’escouade, les
Eidolons de la nuit ; dans Path of Exile 2, les builds que le joueur a
enregistrés et les passifs pris. Le widget liste dans son manifeste les
fonctionnalités qu’il veut, et PlayerVox OverCrow lui donne leur état, prêt
à afficher : les noms du jeu dans la langue du jeu à côté d’ID stables, des
heures en millisecondes Unix, des durées en secondes. Cette page couvre ce
que tous les jeux partagent ; chaque jeu a sa page :
[Warframe](warframe.md) et [Path of Exile 2](path-of-exile-2.md).

C’est la logique du compagnon de mission de
[`docs/content/examples/warframe-mission`](../examples/warframe-mission/) :
il affiche le nœud, le type de mission, la vague, la rotation de la
prochaine récompense et l’issue de la dernière mission. `info` porte l’état
courant ; `events`, que Warframe ajoute, dit ce qui vient de se passer.

<!-- source: docs/content/examples/warframe-mission/logic.ts -->
```ts
let lastSeq = 0;
gameEvents.warframe.subscribe((update) => {
  if (!update.ok) return; // not declared or not granted
  const { features, info, events } = update.value;
  state.ready = features.mission === "available";
  state.node = info.mission?.node.name ?? info.mission?.node.id ?? "";
  state.type = info.mission?.type?.name ?? info.mission?.type?.id ?? "";
  state.wave = info.progress?.wave ?? null;
  state.rotation = info.progress?.rotation ?? null;
  for (const event of events) {
    if (event.seq <= lastSeq) continue; // seen in an earlier update
    lastSeq = event.seq;
    if (event.type === "mission_ended") state.lastResult = event.mission.result ?? "ended";
  }
});
```

## Jeux pris en charge

| Jeu | Fonctionnalités |
| --- | --- |
| [Warframe](warframe.md) | `warframe.location`, `warframe.mission`, `warframe.progress`, `warframe.squad`, `warframe.eidolons`, `warframe.world`, `warframe.rewards`, `warframe.relicRewards` |
| [Path of Exile 2](path-of-exile-2.md) | `poe2.builds`, `poe2.passives` |

### Warframe

La page [Warframe](warframe.md) contient tout ce qu’un widget peut
utiliser : ses fonctionnalités, `info`, les événements, les rotations, les
noms et les ID.

### Path of Exile 2

La page [Path of Exile 2](path-of-exile-2.md) contient tout ce qu’un
widget peut utiliser : ses fonctionnalités, `info`, l’ouverture du dossier
des builds, les noms et les ID.

## Déclarer les fonctionnalités

`permissions.gameEvents` liste les fonctionnalités que le widget suit,
chacune `<game>.<feature>` :

<!-- source: docs/content/examples/warframe-mission/manifest.json -->
```json
  "permissions": {
    "gameEvents": ["warframe.mission", "warframe.progress"]
  }
```

- Chaque fonctionnalité une fois. Un widget ne reçoit rien d’une
  fonctionnalité qu’il ne liste pas.
- Le joueur voit chaque fonctionnalité avant d’installer le widget. Comme
  toute permission, les événements de jeu peuvent être refusés ou retirés
  dans le Centre de contrôle.
- Une version qui liste une fonctionnalité Warframe exige la fonctionnalité
  de catalogue `game-events-warframe` : le catalogue ne la propose qu’à un
  PlayerVox OverCrow qui a les événements de jeu Warframe, et une
  application plus ancienne garde la version précédente.
  `warframe.relicRewards` exige à la place
  `game-events-warframe-relic-rewards`, et une fonctionnalité Path of
  Exile 2 `game-events-poe2`, de la même façon.
- Les événements de jeu ne sont pas sensibles : un widget peut les suivre
  et utiliser aussi le réseau, des liens, le presse-papiers ou un compte.
  Voir [Confidentialité](#confidentialité).
- Pour la revue, chaque fonctionnalité est une clé de permission,
  `gameEvent:warframe.mission`, avec sa justification
  ([clés de permission](cli.md#clés-de-permission)).

## Suivre un jeu

Chaque jeu a un abonnement : `gameEvents.warframe.subscribe(listener)`,
sans paramètre, et `gameEvents.poe2.subscribe({ build }, listener)`
(voir [Path of Exile 2](path-of-exile-2.md#déclarer-et-suivre)). Il
donne une valeur aussitôt, puis une nouvelle à chaque changement de ce que
le widget suit.

| Membre | Signification |
| --- | --- |
| `playing` | `true` tant que le jeu est le jeu actif dans PlayerVox OverCrow. Que les données en dépendent ou non tient au jeu : sa page le dit. |
| `features` | Le statut de chaque fonctionnalité du jeu. |
| `info` | L’état de chaque fonctionnalité que le widget suit, prêt à afficher. `null` pour les autres, et tant que rien n’est encore connu. |

La valeur de chaque jeu a ces trois membres ; Warframe ajoute `session`,
`glossary` et `events`.

Le statut d’une fonctionnalité est l’un de :

- `available` : PlayerVox OverCrow la suit sur cet ordinateur.
- `unavailable` : PlayerVox OverCrow ne peut pas la suivre. Affichez ce que
  vous avez, et dites que la donnée manque.
- `absent` (Path of Exile 2 seulement) : le jeu, son dossier des builds ou
  son journal n’est pas trouvé sur cet ordinateur. Warframe dit
  `unavailable` pour un jeu qu’il ne trouve pas.
- `undeclared` : le manifeste ne la liste pas.

La page de chaque jeu dit quand une fonctionnalité prend chaque statut :
[Warframe](warframe.md#déclarer-et-suivre),
[Path of Exile 2](path-of-exile-2.md#déclarer-et-suivre).

Un abonnement échoue avec `permission_denied` quand `gameEvents` ne liste
aucune fonctionnalité du jeu ou que l’utilisateur ne l’a pas accordée, et
avec `busy` quand le widget en a déjà un. Les formes complètes sont
[`WarframeEvents`](result-shapes.md#warframeevents) et
[`Poe2Events`](result-shapes.md#poe2events).

## Confidentialité

Les événements de jeu ne sont pas sensibles, pseudos du joueur et de son
escouade compris. Un widget qui les suit peut aussi déclarer le réseau, et
donc envoyer ce qu’il reçoit à son serveur. Le joueur voit chaque
fonctionnalité avant d’installer le widget, et la politique de
confidentialité du widget dit ce qu’il envoie. Voir
[la sécurité](security.md#permissions-et-consentement).

Ce que PlayerVox OverCrow lit sur le PC du joueur et ce qu’il télécharge
dépend du jeu : voir [Warframe](warframe.md#confidentialité) et
[Path of Exile 2](path-of-exile-2.md#confidentialité). Quand il lit la
fenêtre du jeu, comme pour l’écran des récompenses de reliques de Warframe,
le widget ne reçoit que des données typées : jamais une image ni le texte
lu.

## Tests

Dans un [scénario](testing.md#scénarios), une étape `gameEvents` dit ce que
le jeu raconte, avec les mots du service : vous n’écrivez jamais rien du
jeu lui-même. La page de chaque jeu montre le scénario de son exemple :
[Warframe](warframe.md#tests),
[Path of Exile 2](path-of-exile-2.md#tests).

- Une étape nomme un jeu et ce qui change : `playing`, `features` (un
  statut par fonctionnalité), `info`, et ce que le service du jeu a en
  plus.
- Les membres d’`info` se fusionnent dans l’état courant : dans Warframe,
  une mission donnée en `{ "state": "ended" }` garde le nœud donné
  avant.
- Le scénario complète ce qu’une étape omet (`null`, `[]`, `0`, `false`, ou
  l’heure de l’étape pour une heure).
- Avant la première étape, le jeu est joué, les fonctionnalités que liste
  le manifeste sont `available`, les autres `undeclared`, et rien n’est
  connu. `fixtures.subscriptions` peut donner à la place une première
  valeur complète, et une étape `publish` une valeur suivante complète.
- Les images sont celles du scénario, dessinées pour le test : déclarez-les
  dans `assets` et nommez-les `fixture:<nom>` là où va une poignée. Ne
  mettez jamais les images du jeu dans un widget.
- Chaque étape est vérifiée à la lecture du scénario : une valeur qui n’a pas
  la forme du service est une erreur avec le chemin du premier membre
  fautif, et une étape ne peut toucher que les fonctionnalités que liste le
  manifeste.
- Un widget dessiné [à la demande](manifest.md#à-la-demande) ne l’est que
  pendant son moment : voir
  [les widgets à la demande](testing.md#widgets-à-la-demande).

Dans un test unitaire, `push("gameEvents.warframe.subscribe", value)` ou
`push("gameEvents.poe2.subscribe", value)` envoie une valeur complète à la
logique ([tests unitaires](testing.md#tests-unitaires)).
