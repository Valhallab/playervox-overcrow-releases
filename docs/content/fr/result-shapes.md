# Formes de résultat

Ce que répondent les services de PlayerVox OverCrow : la forme de chaque
résultat et de chaque mise à jour d’abonnement. Le SDK exporte pour chaque
forme un type TypeScript du même nom : la logique n’a donc jamais à les
décrire à la main.

<!-- source: widgets/stopwatch/logic.ts -->
```ts
declare module "@overcrow/sdk" {
  interface WidgetState {
    /** The latest state, or `null` while it is unknown. */
    stopwatch: Stopwatch | null;
    /** The buttons take input only in Interactive mode. */
    interactive: boolean;
  }
}
```

Le widget Chronomètre garde dans son état la dernière valeur `Stopwatch`, et
la vue en lit les membres :

<!-- source: widgets/stopwatch/view.ocml -->
```xml
      <elapsed class="value" base={state.stopwatch.elapsedMs} at={state.stopwatch.at} running={state.stopwatch.running} format="hh:mm:ss.cc"/>
```

## Lire une forme

- Une forme est un enregistrement exact : chaque membre est présent, et un
  membre sans valeur vaut `null` ; il n’est jamais absent.
- « texte ou `null` » signifie que le membre peut valoir `null` : testez-le
  avant de l’afficher.
- Un entier est inférieur à 2^53 : il est donc exact en JavaScript. Les
  temps sont en millisecondes : « Millisecondes Unix » compte depuis 1970 en
  UTC, comme `Date.now()`.
- Un membre accompagné de `offsetMinutes` est un horodatage à mettre en
  forme avec ce décalage UTC ; voir
  [heure, dates et nombres](logic.md#heure-dates-et-nombres).
- Un identifiant `asset:` est une image que PlayerVox OverCrow détient pour
  le widget : liez-le au `src` d’une `image` ou d’un `avatar`, ou
  dessinez-le sur un canvas. Ce n’est pas une URL, et ses octets ne peuvent
  pas être lus.
- Un abonnement dont la forme est « … ou `null` » livre `null` quand il n’y
  a rien à afficher : pas de jeu actif, pas de lecteur multimédia.

La [référence des services](service-reference.md) indique quel service donne
quelle forme.

## Formes

<!-- generated:result-shapes -->
### `HttpResponse`

Réponse de `http.fetch`. `{ status, contentType, headers }` ou `{ status, asset, headers }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `status` | entier | Code d’état HTTP. |
| `contentType` | texte ou `null` | Type de média de la réponse ; le SDK y ajoute le corps décodé, `body`. |
| `headers` | [`HttpHeaders`](#httpheaders) | Les en-têtes de la réponse parmi `RESPONSE_HEADERS`. |

| Membre | Forme | Signification |
| --- | --- | --- |
| `status` | entier | Code d’état HTTP. |
| `asset` | identifiant `asset:` | L’image décodée (`as: "image"`). |
| `headers` | [`HttpHeaders`](#httpheaders) | Les en-têtes de la réponse parmi `RESPONSE_HEADERS`. |

### `HttpHeaders`

En-têtes d’une réponse de `http.fetch`, par nom en minuscules : seulement ceux de `RESPONSE_HEADERS` que la réponse contient, chacun en ASCII imprimable d’au plus 256 octets ; un en-tête répété est joint par `, `. Aucun autre en-tête n’atteint le widget. `{ retry-after?, ratelimit?, ratelimit-policy?, ratelimit-limit?, ratelimit-remaining?, ratelimit-reset?, x-ratelimit-limit?, x-ratelimit-remaining?, x-ratelimit-reset?, date?, etag?, last-modified?, cache-control?, expires?, age? }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `retry-after` | texte | Présent quand la réponse le contient. |
| `ratelimit` | texte | Présent quand la réponse le contient. |
| `ratelimit-policy` | texte | Présent quand la réponse le contient. |
| `ratelimit-limit` | texte | Présent quand la réponse le contient. |
| `ratelimit-remaining` | texte | Présent quand la réponse le contient. |
| `ratelimit-reset` | texte | Présent quand la réponse le contient. |
| `x-ratelimit-limit` | texte | Présent quand la réponse le contient. |
| `x-ratelimit-remaining` | texte | Présent quand la réponse le contient. |
| `x-ratelimit-reset` | texte | Présent quand la réponse le contient. |
| `date` | texte | Présent quand la réponse le contient. |
| `etag` | texte | Présent quand la réponse le contient. |
| `last-modified` | texte | Présent quand la réponse le contient. |
| `cache-control` | texte | Présent quand la réponse le contient. |
| `expires` | texte | Présent quand la réponse le contient. |
| `age` | texte | Présent quand la réponse le contient. |

### `Session`

Durée de la session du jeu actif. `{ elapsedMs, at }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `elapsedMs` | entier | Temps écoulé depuis le démarrage du processus du jeu. |
| `at` | entier | Instant de l’horloge monotone de l’hôte, en ms, auquel `elapsedMs` a été mesuré. |

### `Game`

Le jeu actif. `{ steamAppId, name }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `steamAppId` | entier ou `null` | App ID Steam, de 1 à 2147483647, ou `null` hors du magasin Steam. |
| `name` | texte ou `null` | Nom dans la liste de jeux de l’utilisateur, une ligne de 512 octets au plus, ou `null`. |

### `Telemetry`

Ressources utilisées par le jeu actif. `{ cpu, ram, cpuTemperature, gpuTemperature, sources }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `cpu` | nombre ou `null` | Part du jeu dans toute la machine, en %, de 0 à 100. |
| `ram` | entier ou `null` | Mémoire résidente du jeu, en octets. |
| `cpuTemperature` | nombre ou `null` | °C. |
| `gpuTemperature` | nombre ou `null` | °C. |
| `sources` | `{ cpuTemperature, gpuTemperature }` | Capteurs dont l’hôte dispose. |
| `sources.cpuTemperature` | booléen | L’hôte dispose d’un capteur pour le CPU. |
| `sources.gpuTemperature` | booléen | L’hôte dispose d’un capteur pour le GPU. |

### `Fps`

Fréquence d’images du jeu actif. `{ fps, stale, status }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `fps` | entier ou `null` | Images par seconde. |
| `stale` | booléen | Aucune mesure depuis 3 s. |
| `status` | `ready` \| `waiting` \| `unsupported` \| `permission_denied` \| `ambiguous` \| `events_lost` \| `unavailable` | État de la mesure. |

### `Stopwatch`

Le chronomètre manuel. `{ running, elapsedMs, at, shortcuts }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `running` | booléen | Il tourne. |
| `elapsedMs` | entier | Temps écoulé à l’instant `at`. |
| `at` | entier | Instant de l’horloge monotone de l’hôte, en ms, auquel `elapsedMs` a été mesuré. |
| `shortcuts` | `{ toggle, reset, bound }` | Raccourcis du chronomètre. |
| `shortcuts.toggle` | texte | Raccourci clavier, mis en forme par l’hôte. |
| `shortcuts.reset` | texte | Raccourci clavier, mis en forme par l’hôte. |
| `shortcuts.bound` | booléen | Les raccourcis sont actifs. |

### `Media`

Le lecteur multimédia courant. `{ player, title, artists, playing, canPrevious, canPlayPause, canNext, cover }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `player` | texte | ID opaque du lecteur courant. |
| `title` | texte ou `null` | Titre du morceau. |
| `artists` | liste de textes | Artistes. |
| `playing` | booléen | En cours de lecture. |
| `canPrevious` | booléen | Le lecteur sait passer au morceau précédent. |
| `canPlayPause` | booléen | Le lecteur sait lire et mettre en pause. |
| `canNext` | booléen | Le lecteur sait passer au morceau suivant. |
| `cover` | identifiant `asset:` ou `null` | Pochette, de 512 px au plus. |

### `NoteItem`

Une entrée de liste de tâches. `{ id, text, checked }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `id` | texte ou `null` | ID de l’entrée. |
| `text` | texte | Texte. |
| `checked` | booléen | Cochée. |

### `Note`

Une note. `{ id, title, body, items }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `id` | texte ou `null` | ID de la note. |
| `title` | texte | Titre. |
| `body` | texte | Texte courant. |
| `items` | liste de [`NoteItem`](#noteitem) | Liste de tâches. |

### `Notes`

Le document de notes de l’utilisateur. `{ active, notes }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `active` | texte ou `null` | ID de la note active. |
| `notes` | liste de [`Note`](#note) | Notes. |

### `CreatedNote`

Réponse de `notes.create`. `{ note }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `note` | [`Note`](#note) | La nouvelle note. |

### `Score`

Note PlayerVox du jeu actif. `{ state, name, score, grade, ratingsCount, criteria }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `state` | `idle` \| `unsupported` \| `loading` \| `ready` \| `no_ratings` \| `not_found` \| `unavailable` | État de la note : `idle` sans jeu actif, `unsupported` pour un jeu sans ID d’application Steam, `loading` jusqu’à la première réponse pour ce jeu (jamais le score du jeu précédent), `ready` et `no_ratings` avec le score, `not_found` pour un jeu que PlayerVox ne reconnaît pas, `unavailable` pendant que l’hôte réessaie. Tout état autre que `ready` et `no_ratings` a un nom et un score `null`, le grade `--`, aucun vote et des critères `null`. |
| `name` | texte ou `null` | Nom du jeu. |
| `score` | nombre ou `null` | 0–100. |
| `grade` | `S+` \| `S` \| `A` \| `B` \| `C` \| `D` \| `F` \| `--` | Grade correspondant au score. |
| `ratingsCount` | entier | Nombre de votes. |
| `criteria` | `{ gameplay, art, tech }` | Scores des critères. |
| `criteria.gameplay` | nombre ou `null` | 0–100. |
| `criteria.art` | nombre ou `null` | 0–100. |
| `criteria.tech` | nombre ou `null` | 0–100. |

### `Rating`

La note PlayerVox que l’utilisateur a donnée au jeu actif. `{ gameplay, art, tech, review, publishedAt, offsetMinutes }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `gameplay` | entier | 0–100. |
| `art` | entier | 0–100. |
| `tech` | entier | 0–100. |
| `review` | texte ou `null` | Texte de l’avis. |
| `publishedAt` | entier ou `null` | Millisecondes Unix. |
| `offsetMinutes` | entier ou `null` | Décalage UTC, en minutes, avec lequel afficher l’horodatage. |

### `RatingState`

La note que l’utilisateur a lui-même donnée au jeu actif, avec son état. `{ state, name, offline, rating }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `state` | `idle` \| `unsupported` \| `loading` \| `ready` \| `unavailable` | État de la note : `idle` sans jeu actif, `unsupported` pour un jeu sans ID d’application Steam, `loading` jusqu’à la première réponse pour ce jeu et ce compte (jamais la note du jeu précédent), `ready` avec la note, `unavailable` pendant que l’hôte retente une lecture qui a échoué. Tout état autre que `ready` a un nom et une note `null`. |
| `name` | texte ou `null` | Nom du jeu sur PlayerVox. |
| `offline` | booléen | PlayerVox est injoignable : la note est la dernière lue, et `playervox.rating.publish` répond `not_connected`. |
| `rating` | [`Rating`](#rating) ou `null` | La note de l’utilisateur ; `null` avant la première. |

### `Review`

Un avis de joueur. `{ id, author, grade, score, text, original, hidden, publishedAt, offsetMinutes }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `id` | texte | ID de l’avis. |
| `author` | texte | Nom de l’auteur. |
| `grade` | `S+` \| `S` \| `A` \| `B` \| `C` \| `D` \| `F` \| `--` | Grade. |
| `score` | entier | 0–100. |
| `text` | texte ou `null` | Texte, traduit quand une traduction existe. |
| `original` | texte ou `null` | Texte non traduit quand `text` est une traduction ; `null` sinon. |
| `hidden` | booléen | Masqué par la communauté : n’affichez le texte que lorsque l’utilisateur le demande. |
| `publishedAt` | entier | Millisecondes Unix. |
| `offsetMinutes` | entier | Décalage UTC, en minutes, avec lequel afficher l’horodatage. |

### `ReviewsState`

Les avis des joueurs sur le jeu actif : ce qu’il faut lire, non les avis eux-mêmes. `{ state, revision, offline }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `state` | `idle` \| `unsupported` \| `ready` | `idle` sans jeu actif, `unsupported` pour un jeu sans ID d’application Steam, `ready` quand `playervox.reviews.page` lit les avis du jeu. |
| `revision` | entier | Change chaque fois que les avis à lire changent : autre jeu, autre compte PlayerVox, ou avis modifiés sur PlayerVox. |
| `offline` | booléen | PlayerVox est injoignable : `playervox.reviews.page` répond `not_connected`. |

### `ReviewsPage`

Une page d’avis de joueurs. `{ gameName, items, page, totalPages, count }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `gameName` | texte | Nom du jeu sur PlayerVox. |
| `items` | liste de [`Review`](#review) | Avis. |
| `page` | entier | Numéro de la page. |
| `totalPages` | entier | Nombre de pages. |
| `count` | entier | Nombre d’avis. |

### `JournalSession`

Une session du journal. `{ id, startedAt, offsetMinutes, durationMs, source }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `id` | texte | ID de la session. |
| `startedAt` | entier | Millisecondes Unix. |
| `offsetMinutes` | entier | Décalage UTC, en minutes, avec lequel afficher l’horodatage. |
| `durationMs` | entier | Durée. |
| `source` | `local` \| `cloud` | Où la session est enregistrée. |

### `JournalState`

Le journal du jeu actif. `{ revision, notice }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `revision` | entier | Change chaque fois que le journal fusionné du jeu actif change. |
| `notice` | `offline` \| `storage_unavailable` \| `full` \| `expired` \| `busy` \| `unavailable` ou `null` | État du journal à afficher au-dessus des sessions : `offline` la synchronisation est hors ligne (les sessions locales restent), `storage_unavailable` le journal local est illisible, `full` le journal local est plein, `expired` la connexion à PlayerVox a expiré, `busy` PlayerVox demande de réessayer plus tard, `unavailable` tout autre échec ; `null` quand il n’y en a pas. |

### `JournalPage`

Une page du journal du jeu. `{ gameName, items, page, next, previous }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `gameName` | texte | Jeu actif ; vide quand l’hôte n’a pas de nom. |
| `items` | liste de [`JournalSession`](#journalsession) | Sessions, de la plus récente à la plus ancienne. |
| `page` | entier | Numéro de la page, à partir de 1. |
| `next` | texte ou `null` | Curseur de la page suivante. |
| `previous` | texte ou `null` | Curseur de la page précédente. |

### `ChatFragment`

Une portion de texte ou une emote d’un message de chat. `{ text }` ou `{ emote, alt }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `text` | texte | Portion de texte. |

| Membre | Forme | Signification |
| --- | --- | --- |
| `emote` | identifiant `asset:` | Image de l’emote. |
| `alt` | texte | Nom de l’emote. |

### `ChatMessage`

Un message de chat. `{ id, author, color, badges, fragments, reply, deleted, receivedAt }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `id` | texte | ID du message. |
| `author` | texte | Nom de l’auteur. |
| `color` | texte ou `null` | Couleur de l’auteur, `#rrggbb`. |
| `badges` | liste d’identifiants `asset:` | Images des badges. |
| `fragments` | liste de [`ChatFragment`](#chatfragment) | Portions du contenu. |
| `reply` | `{ author, text }` ou `null` | Le message auquel celui-ci répond. |
| `reply.author` | texte | Auteur du message auquel celui-ci répond. |
| `reply.text` | texte | Texte du message auquel celui-ci répond. |
| `deleted` | booléen | Supprimé par un modérateur. |
| `receivedAt` | entier | Moment où l’hôte a reçu le message, en millisecondes Unix de l’horloge de l’hôte : comparez-le à `Date.now()` pour connaître l’âge d’un message (l’estompage du mode passif), y compris après un `reset`. |

### `AccountStatus`

État d’un compte tiers que le widget déclare. `{ state }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `state` | `signed_out` \| `pending` \| `connected` \| `refused` \| `expired` | État du compte ; la connexion est dessinée par l’hôte. |

### `TwitchChat`

État du chat Twitch. `{ account, channel, joinState, failure, favorites, canSend, generation, reset, messages, removed, skipped }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `account` | `signed_out` \| `pending` \| `connected` \| `expired` | État du compte Twitch ; la connexion est affichée par l’hôte. |
| `channel` | texte ou `null` | Identifiant de la chaîne rejointe. |
| `joinState` | `idle` \| `connecting` \| `joined` \| `reconnecting` \| `failed` | État de la connexion à la chaîne. |
| `failure` | `channel_unavailable` \| `connection` \| `provider` \| `limit` ou `null` | Pourquoi `joinState` vaut `failed`, sous la forme d’une catégorie fixe : la chaîne n’existe pas ou refuse le compte, la connexion a échoué, Twitch a répondu quelque chose d’inattendu, ou un autre widget occupe l’unique connexion de l’hôte au chat (`limit`). `null` dans tout autre état. Un échec lié au compte n’y figure pas : c’est l’hôte qui l’affiche. |
| `favorites` | liste de textes | Chaînes favorites. |
| `canSend` | booléen | Un message peut être envoyé maintenant. |
| `generation` | entier | Change avec la chaîne ou le compte. |
| `reset` | booléen | `messages` remplace toute la liste. |
| `messages` | liste de [`ChatMessage`](#chatmessage) | Messages, du plus ancien au plus récent : toute la liste avec `reset` ; sinon les nouveaux messages, à ajouter, et les messages modifiés, qui remplacent sur place celui de même `id`. |
| `removed` | liste de textes | ID des messages retirés. |
| `skipped` | entier | Nouveaux messages que l’hôte a laissés de côté depuis la mise à jour précédente, parce que le chat va plus vite qu’il ne transmet ; 0 avec `reset`. Un retrait n’est jamais laissé de côté. |

### `TwitchEvent`

Un événement Twitch en direct. `{ seq, type, at, data }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `seq` | entier | Rang de l'événement dans l'abonnement, à partir de 1, sans trou sauf si des événements ont été perdus. |
| `type` | `channel.goal.begin` \| `channel.goal.progress` \| `channel.goal.end` \| `channel.follow` \| `channel.hype_train.begin` \| `channel.hype_train.progress` \| `channel.hype_train.end` \| `channel.cheer` \| `channel.subscribe` \| `channel.subscription.gift` \| `channel.subscription.message` \| `channel.poll.begin` \| `channel.poll.progress` \| `channel.poll.end` \| `channel.prediction.begin` \| `channel.prediction.progress` \| `channel.prediction.lock` \| `channel.prediction.end` | Le type EventSub, parmi ceux de l'abonnement. |
| `at` | entier | Quand l'hôte l'a reçu, en millisecondes Unix de l'horloge de l'hôte. |
| `data` | JSON | La projection de l'événement par l'hôte : les champs de la table du type sous les noms de Twitch, `null` là où Twitch n'a rien envoyé. |

### `TwitchEvents`

Événements Twitch en direct des types que le widget déclare. `{ state, reason, events }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `state` | `live` \| `off` | `live` tant que l'hôte est abonné chez Twitch. |
| `reason` | `connecting` \| `not_connected` \| `unavailable` ou `null` | Pourquoi l'état est `off` ; `null` en `live`. |
| `events` | liste de [`TwitchEvent`](#twitchevent) | Les derniers événements, du plus ancien au plus récent. |

### `SteamEvent`

Un événement Steam local. `{ seq, type, at, data }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `seq` | entier | Rang de l'événement dans l'abonnement, à partir de 1, sans trou sauf si des événements ont été perdus. |
| `type` | `stats.saved` | Le type, parmi ceux de l'abonnement. |
| `at` | entier | Quand le client Steam l'a enregistré, en millisecondes Unix de l'horloge de l'hôte, jamais après la mise à jour. |
| `data` | JSON | Les champs de la table du type : `{ appid }` pour `stats.saved`. |

### `SteamEvents`

Événements Steam locaux des types que le widget déclare, pour le compte qu'il nomme. `{ state, reason, events }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `state` | `live` \| `off` | `live` tant que l'hôte surveille les stats du client Steam sur cet ordinateur. |
| `reason` | `connecting` \| `not_connected` \| `unavailable` ou `null` | Pourquoi l'état est `off` ; `null` en `live`. |
| `events` | liste de [`SteamEvent`](#steamevent) | Les derniers événements, du plus ancien au plus récent. |

### `SteamLocalAchievement`

Un succès que le client Steam de cet ordinateur a enregistré comme débloqué. `{ name, unlockedAt }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `name` | texte | Le nom d’API du succès, au plus 128 octets d’ASCII imprimable. |
| `unlockedAt` | entier ou `null` | Quand il a été débloqué, en millisecondes Unix ; `null` si Steam n’a enregistré aucune date. |

### `SteamLocalAchievements`

Les succès débloqués d’un jeu, lus sur cet ordinateur pour le compte que le widget nomme. `{ appid, total, achievements }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `appid` | entier | Le jeu demandé. |
| `total` | entier | Combien de succès du jeu les fichiers tiennent pour débloqués. |
| `achievements` | liste de [`SteamLocalAchievement`](#steamlocalachievement) | Une page de ceux-ci, du plus récent au plus ancien (dates `null` en dernier, puis par nom). |

### `WarframeName`

Un élément de Warframe, nommé. `{ id, name }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `id` | texte | Notre ID stable, en `snake_case`, listé dans la page des événements de jeu. |
| `name` | texte ou `null` | Son nom dans la langue du jeu, une ligne d’au plus 128 octets ; `null` quand PlayerVox OverCrow n’en a pas encore. |

### `WarframeNode`

Un nœud de la carte stellaire. `{ id, name }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `id` | texte | La clé du nœud propre au jeu (`SolNode195`, `ClanNode…`, `SettlementNode…`), telle que la nomment les données publiques comme les tables de butin et l’état du monde. |
| `name` | texte ou `null` | Son nom dans la langue du jeu, ou `null` quand PlayerVox OverCrow n’en a pas encore (nouveau contenu). |

### `WarframeEvents`

Les événements de jeu de Warframe, pour les fonctionnalités que le widget liste. `{ playing, session, glossary, features, info, events }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `playing` | booléen | Si Warframe est le jeu actif dans PlayerVox OverCrow. |
| `session` | `{ startedAt, language }` ou `null` | La session Warframe suivie, ou `null` avant la première ; chaque lancement est une nouvelle session. |
| `session.startedAt` | entier | Quand Warframe a été lancé, en millisecondes Unix. |
| `session.language` | `de` \| `en` \| `es` \| `fr` \| `it` \| `ja` \| `ko` \| `pl` \| `pt` \| `ru` \| `tc` \| `th` \| `tr` \| `uk` \| `zh` ou `null` | La langue du jeu (`en`, `fr`, `de`…) ; `null` tant que le jeu ne l’a pas dite. |
| `glossary` | [`WarframeGlossary`](#warframeglossary) | Des mots du jeu dans la langue du jeu, quelles que soient les fonctionnalités que suit le widget. |
| `features` | [`WarframeFeatures`](#warframefeatures) | Le statut de chaque fonctionnalité. |
| `info` | [`WarframeInfo`](#warframeinfo) | L’état de chaque fonctionnalité que le widget suit. |
| `events` | liste de [`WarframeEvent`](#warframeevent) | Les derniers événements des fonctionnalités que le widget suit, du plus ancien au plus récent. |

### `WarframeGlossary`

Les mots du jeu qu’un widget affiche seuls, dans la langue du jeu, pour qu’il n’en écrive jamais lui-même. `{ language, damage, era, fissure, activity, place, eidolon, faction, cycle, term, refinement, icons }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `language` | `en` \| `fr` | La langue de ces mots : celle du jeu quand PlayerVox OverCrow les a dans celle-ci, l’anglais sinon. |
| `damage` | `{ impact, puncture, slash, heat, cold, electricity, toxin, blast, corrosive, gas, magnetic, radiation, viral }` | Les types de dégâts, par notre ID. |
| `damage.impact` | texte | Son nom dans la langue de `glossary.language`. |
| `damage.puncture` | texte | Son nom dans la langue de `glossary.language`. |
| `damage.slash` | texte | Son nom dans la langue de `glossary.language`. |
| `damage.heat` | texte | Son nom dans la langue de `glossary.language`. |
| `damage.cold` | texte | Son nom dans la langue de `glossary.language`. |
| `damage.electricity` | texte | Son nom dans la langue de `glossary.language`. |
| `damage.toxin` | texte | Son nom dans la langue de `glossary.language`. |
| `damage.blast` | texte | Son nom dans la langue de `glossary.language`. |
| `damage.corrosive` | texte | Son nom dans la langue de `glossary.language`. |
| `damage.gas` | texte | Son nom dans la langue de `glossary.language`. |
| `damage.magnetic` | texte | Son nom dans la langue de `glossary.language`. |
| `damage.radiation` | texte | Son nom dans la langue de `glossary.language`. |
| `damage.viral` | texte | Son nom dans la langue de `glossary.language`. |
| `era` | `{ lith, meso, neo, axi, requiem, omnia }` | Les ères des Fissures du Néant. |
| `era.lith` | texte | Son nom dans la langue de `glossary.language`. |
| `era.meso` | texte | Son nom dans la langue de `glossary.language`. |
| `era.neo` | texte | Son nom dans la langue de `glossary.language`. |
| `era.axi` | texte | Son nom dans la langue de `glossary.language`. |
| `era.requiem` | texte | Son nom dans la langue de `glossary.language`. |
| `era.omnia` | texte | Son nom dans la langue de `glossary.language`. |
| `fissure` | `{ lith, meso, neo, axi, requiem, omnia }` | Une Fissure du Néant de chaque ère, par l’ID de l’ère. |
| `fissure.lith` | texte | Son nom dans la langue de `glossary.language`. |
| `fissure.meso` | texte | Son nom dans la langue de `glossary.language`. |
| `fissure.neo` | texte | Son nom dans la langue de `glossary.language`. |
| `fissure.axi` | texte | Son nom dans la langue de `glossary.language`. |
| `fissure.requiem` | texte | Son nom dans la langue de `glossary.language`. |
| `fissure.omnia` | texte | Son nom dans la langue de `glossary.language`. |
| `activity` | `{ sortie, archon_hunt, netracells, circuit, nightwave, baro_ki_teer, void_fissure, arbitration, steel_path, void_storm }` | Des activités du jeu. |
| `activity.sortie` | texte | Son nom dans la langue de `glossary.language`. |
| `activity.archon_hunt` | texte | Son nom dans la langue de `glossary.language`. |
| `activity.netracells` | texte | Son nom dans la langue de `glossary.language`. |
| `activity.circuit` | texte | Son nom dans la langue de `glossary.language`. |
| `activity.nightwave` | texte | Son nom dans la langue de `glossary.language`. |
| `activity.baro_ki_teer` | texte | Son nom dans la langue de `glossary.language`. |
| `activity.void_fissure` | texte | Son nom dans la langue de `glossary.language`. |
| `activity.arbitration` | texte | Son nom dans la langue de `glossary.language`. |
| `activity.steel_path` | texte | Son nom dans la langue de `glossary.language`. |
| `activity.void_storm` | texte | Son nom dans la langue de `glossary.language`. |
| `place` | `{ drifter_camp, larunda_relay, vesper_relay, strata_relay, kronia_relay, orcus_relay, cetus, fortuna, necralisk, sanctum_anatomica, chrysalith, hollvania_central_mall, maroos_bazaar, iron_wake, plains_of_eidolon, orb_vallis, cambion_drift }` | Les lieux qui ne sont pas un nœud. |
| `place.drifter_camp` | texte | Son nom dans la langue de `glossary.language`. |
| `place.larunda_relay` | texte | Son nom dans la langue de `glossary.language`. |
| `place.vesper_relay` | texte | Son nom dans la langue de `glossary.language`. |
| `place.strata_relay` | texte | Son nom dans la langue de `glossary.language`. |
| `place.kronia_relay` | texte | Son nom dans la langue de `glossary.language`. |
| `place.orcus_relay` | texte | Son nom dans la langue de `glossary.language`. |
| `place.cetus` | texte | Son nom dans la langue de `glossary.language`. |
| `place.fortuna` | texte | Son nom dans la langue de `glossary.language`. |
| `place.necralisk` | texte | Son nom dans la langue de `glossary.language`. |
| `place.sanctum_anatomica` | texte | Son nom dans la langue de `glossary.language`. |
| `place.chrysalith` | texte | Son nom dans la langue de `glossary.language`. |
| `place.hollvania_central_mall` | texte | Son nom dans la langue de `glossary.language`. |
| `place.maroos_bazaar` | texte | Son nom dans la langue de `glossary.language`. |
| `place.iron_wake` | texte | Son nom dans la langue de `glossary.language`. |
| `place.plains_of_eidolon` | texte | Son nom dans la langue de `glossary.language`. |
| `place.orb_vallis` | texte | Son nom dans la langue de `glossary.language`. |
| `place.cambion_drift` | texte | Son nom dans la langue de `glossary.language`. |
| `eidolon` | `{ teralyst, gantulyst, hydrolyst }` | Les Eidolons. |
| `eidolon.teralyst` | texte | Son nom dans la langue de `glossary.language`. |
| `eidolon.gantulyst` | texte | Son nom dans la langue de `glossary.language`. |
| `eidolon.hydrolyst` | texte | Son nom dans la langue de `glossary.language`. |
| `faction` | `{ grineer, corpus, infested, corrupted, sentient, narmer, murmur, scaldra, techrot, tenno }` | Les factions. |
| `faction.grineer` | texte | Son nom dans la langue de `glossary.language`. |
| `faction.corpus` | texte | Son nom dans la langue de `glossary.language`. |
| `faction.infested` | texte | Son nom dans la langue de `glossary.language`. |
| `faction.corrupted` | texte | Son nom dans la langue de `glossary.language`. |
| `faction.sentient` | texte | Son nom dans la langue de `glossary.language`. |
| `faction.narmer` | texte | Son nom dans la langue de `glossary.language`. |
| `faction.murmur` | texte | Son nom dans la langue de `glossary.language`. |
| `faction.scaldra` | texte | Son nom dans la langue de `glossary.language`. |
| `faction.techrot` | texte | Son nom dans la langue de `glossary.language`. |
| `faction.tenno` | texte | Son nom dans la langue de `glossary.language`. |
| `cycle` | `{ day, night, warm, cold, fass, vome }` | Les états des cycles des mondes ouverts. |
| `cycle.day` | texte | Son nom dans la langue de `glossary.language`. |
| `cycle.night` | texte | Son nom dans la langue de `glossary.language`. |
| `cycle.warm` | texte | Son nom dans la langue de `glossary.language`. |
| `cycle.cold` | texte | Son nom dans la langue de `glossary.language`. |
| `cycle.fass` | texte | Son nom dans la langue de `glossary.language`. |
| `cycle.vome` | texte | Son nom dans la langue de `glossary.language`. |
| `term` | `{ reactant, relic, credits }` | D’autres mots du jeu. |
| `term.reactant` | texte | Son nom dans la langue de `glossary.language`. |
| `term.relic` | texte | Son nom dans la langue de `glossary.language`. |
| `term.credits` | texte | Son nom dans la langue de `glossary.language`. |
| `refinement` | `{ intact, exceptional, flawless, radiant }` | Les raffinements d’une relique. |
| `refinement.intact` | texte | Son nom dans la langue de `glossary.language`. |
| `refinement.exceptional` | texte | Son nom dans la langue de `glossary.language`. |
| `refinement.flawless` | texte | Son nom dans la langue de `glossary.language`. |
| `refinement.radiant` | texte | Son nom dans la langue de `glossary.language`. |
| `icons` | [`WarframeGlossaryIcons`](#warframeglossaryicons) | Les symboles du jeu, en images. |

### `WarframeGlossaryIcons`

Les symboles du jeu, téléchargés une fois par PlayerVox OverCrow sur le PC du joueur ; chacun `null` jusque-là, ou tant que la source ne répond pas. `{ damage }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `damage` | `{ impact, puncture, slash, heat, cold, electricity, toxin, blast, corrosive, gas, magnetic, radiation, viral }` | Les symboles des types de dégâts, par notre ID : ceux du wiki officiel de Warframe, en carré de 72 px, le symbole de 64 px au milieu ; les pâles (`impact`, `puncture`, `slash`, `radiation`) avec un halo sombre très doux qui les garde lisibles sur un fond clair. |
| `damage.impact` | identifiant `asset:` ou `null` | Poignée `asset:` de son symbole, `null` tant que PlayerVox OverCrow n’en a pas. |
| `damage.puncture` | identifiant `asset:` ou `null` | Poignée `asset:` de son symbole, `null` tant que PlayerVox OverCrow n’en a pas. |
| `damage.slash` | identifiant `asset:` ou `null` | Poignée `asset:` de son symbole, `null` tant que PlayerVox OverCrow n’en a pas. |
| `damage.heat` | identifiant `asset:` ou `null` | Poignée `asset:` de son symbole, `null` tant que PlayerVox OverCrow n’en a pas. |
| `damage.cold` | identifiant `asset:` ou `null` | Poignée `asset:` de son symbole, `null` tant que PlayerVox OverCrow n’en a pas. |
| `damage.electricity` | identifiant `asset:` ou `null` | Poignée `asset:` de son symbole, `null` tant que PlayerVox OverCrow n’en a pas. |
| `damage.toxin` | identifiant `asset:` ou `null` | Poignée `asset:` de son symbole, `null` tant que PlayerVox OverCrow n’en a pas. |
| `damage.blast` | identifiant `asset:` ou `null` | Poignée `asset:` de son symbole, `null` tant que PlayerVox OverCrow n’en a pas. |
| `damage.corrosive` | identifiant `asset:` ou `null` | Poignée `asset:` de son symbole, `null` tant que PlayerVox OverCrow n’en a pas. |
| `damage.gas` | identifiant `asset:` ou `null` | Poignée `asset:` de son symbole, `null` tant que PlayerVox OverCrow n’en a pas. |
| `damage.magnetic` | identifiant `asset:` ou `null` | Poignée `asset:` de son symbole, `null` tant que PlayerVox OverCrow n’en a pas. |
| `damage.radiation` | identifiant `asset:` ou `null` | Poignée `asset:` de son symbole, `null` tant que PlayerVox OverCrow n’en a pas. |
| `damage.viral` | identifiant `asset:` ou `null` | Poignée `asset:` de son symbole, `null` tant que PlayerVox OverCrow n’en a pas. |

### `WarframeEarned`

Les rotations obtenues par une mission. `{ rotations, totals }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `rotations` | liste de `A` \| `B` \| `C` | Les rotations obtenues, dans l’ordre, les 64 dernières. |
| `totals` | `{ A, B, C }` | Combien de chacune, toutes comptées. |
| `totals.A` | entier | Rotations A obtenues. |
| `totals.B` | entier | Rotations B obtenues. |
| `totals.C` | entier | Rotations C obtenues. |

### `WarframeFeatures`

Le statut de chaque fonctionnalité Warframe. `{ location, mission, progress, squad, eidolons, world, rewards, relicRewards }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `location` | `available` \| `unavailable` \| `undeclared` | `available`, `unavailable` ou `undeclared`. |
| `mission` | `available` \| `unavailable` \| `undeclared` | `available`, `unavailable` ou `undeclared`. |
| `progress` | `available` \| `unavailable` \| `undeclared` | `available`, `unavailable` ou `undeclared`. |
| `squad` | `available` \| `unavailable` \| `undeclared` | `available`, `unavailable` ou `undeclared`. |
| `eidolons` | `available` \| `unavailable` \| `undeclared` | `available`, `unavailable` ou `undeclared`. |
| `world` | `available` \| `unavailable` \| `undeclared` | `available`, `unavailable` ou `undeclared`. |
| `rewards` | `available` \| `unavailable` \| `undeclared` | `available`, `unavailable` ou `undeclared`. |
| `relicRewards` | `available` \| `unavailable` \| `undeclared` | `available`, `unavailable` ou `undeclared`. `unavailable` : la capture est impossible sur ce système. |

### `WarframeInfo`

L’état de chaque fonctionnalité Warframe ; `null` pour une fonctionnalité que le widget ne suit pas. `{ location, mission, progress, squad, eidolons, world, relicRewards }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `location` | [`WarframeLocation`](#warframelocation) ou `null` | Où est le joueur ; `null` tant que Warframe n’est pas joué. |
| `mission` | [`WarframeMission`](#warframemission) ou `null` | La dernière mission de la session. |
| `progress` | [`WarframeProgress`](#warframeprogress) ou `null` | La progression de la dernière mission. |
| `squad` | [`WarframeSquad`](#warframesquad) ou `null` | L’escouade. |
| `eidolons` | [`WarframeEidolons`](#warframeeidolons) ou `null` | La nuit sur les Plaines d’Eidolon. |
| `world` | [`WarframeWorld`](#warframeworld) ou `null` | Le monde du jour et de la semaine, que Warframe soit joué ou non. |
| `relicRewards` | [`WarframeRelicRewards`](#warframerelicrewards) ou `null` | Le dernier écran des récompenses de reliques de la session, ouvert ou fermé ; `null` avant le premier. |

### `WarframeLocation`

Où est le joueur. `{ kind, place, since }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `kind` | `orbiter` \| `relay` \| `hub` \| `open_world` \| `mission` \| `dojo` \| `other` | Le genre de lieu. |
| `place` | [`WarframeName`](#warframename) ou `null` | Lequel : une ville, un relais ou un monde ouvert de nos lieux, ou le nœud d’une mission ; `null` quand le jeu ne le dit pas. |
| `since` | entier | Quand le joueur est arrivé, en millisecondes Unix. |

### `WarframeMission`

Une mission Warframe. `{ state, node, planet, type, faction, enemyLevel, fissure, modifiers, selectedAt, loadingAt, startedAt, endedAt, result, durationSeconds, rewards, rewardsPending, earned, credits, typeAtLoading, relic }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `state` | `selected` \| `loading` \| `in_progress` \| `ended` | `selected` sur la carte stellaire, `loading`, `in_progress` ou `ended`. |
| `node` | [`WarframeNode`](#warframenode) | Le nœud. |
| `planet` | [`WarframeName`](#warframename) ou `null` | Sa planète ou sa région. |
| `type` | [`WarframeName`](#warframename) ou `null` | Le type de mission ; `null` pour un type que nous ne connaissons pas. |
| `faction` | [`WarframeName`](#warframename) ou `null` | La faction ennemie. |
| `enemyLevel` | `{ min, max }` ou `null` | Les niveaux des ennemis du nœud. |
| `enemyLevel.min` | entier | Niveau d’ennemi le plus bas. |
| `enemyLevel.max` | entier | Niveau d’ennemi le plus haut. |
| `fissure` | [`WarframeName`](#warframename) ou `null` | L’ère d’une mission de Fissure du Néant. |
| `modifiers` | liste de [`WarframeModifier`](#warframemodifier) | Ce qui modifie la mission, au plus 8. |
| `selectedAt` | entier ou `null` | Quand elle a été choisie, en millisecondes Unix. |
| `loadingAt` | entier ou `null` | Quand son chargement a commencé. |
| `startedAt` | entier ou `null` | Quand la partie a commencé. |
| `endedAt` | entier ou `null` | Quand elle s’est terminée. |
| `result` | `succeeded` \| `failed` \| `aborted` ou `null` | `succeeded`, `failed` ou `aborted` ; `null` avant la fin, ou quand le jeu ne l’a pas dit. |
| `durationSeconds` | nombre ou `null` | Du début de la partie à la fin, en secondes, à la milliseconde près. |
| `rewards` | [`WarframeRewards`](#warframerewards) ou `null` | Ce que la mission peut rapporter, pour un widget qui suit `warframe.rewards` ; `null` sinon, pour un nœud sans table de butin, ou pour une mission dont la table n’est pas publique ou pas encore connue. |
| `rewardsPending` | booléen | `true` tant que `rewards` vaut `null` pour le moment : la table qui s’applique n’est pas encore connue (un nœud de la Sortie ou de la Chasse aux Archontes du jour, choisi mais pas chargé ; l’état du monde ou les tables de butin pas encore lus). `false` sinon, `rewards` donné ou non. |
| `earned` | [`WarframeEarned`](#warframeearned) ou `null` | Les rotations obtenues depuis le début, pour un type à rotations ; `null` sinon ou avant le début. |
| `credits` | entier ou `null` | La prime de fin de mission en crédits, telle que son écran de fin la verse ; pas les crédits ramassés pendant la mission. `null` avant la fin, ou quand le jeu ne le dit pas (mission abandonnée). |
| `typeAtLoading` | booléen | `true` quand le jeu remplace le type que le world state publie pour ce nœud : `type` reste `null` jusqu’au chargement de la mission, puis vaut le type choisi par le jeu. `false` sinon. |
| `relic` | [`WarframeRelic`](#warframerelic) ou `null` | La relique que le joueur a équipée pour une Fissure du Néant, dès que le jeu a demandé de la confirmer ; gardée sur la mission terminée. `null` sinon. |

### `WarframeRelic`

Une relique équipée pour une Fissure du Néant. `{ id, name, era, refinement, icon, iconPending, items, reward }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `id` | texte | Notre ID : le nom anglais de la relique en `snake_case` (`meso_f5_relic`). |
| `name` | texte | Son nom dans la langue du jeu, ou en anglais tant que PlayerVox OverCrow n’en a pas la traduction. |
| `era` | [`WarframeName`](#warframename) | Son ère. |
| `refinement` | [`WarframeName`](#warframename) ou `null` | Son raffinement (`intact`, `exceptional`, `flawless`, `radiant`) ; `null` quand les mots du jeu ne le disent pas (aucun objet n’a alors de chance). |
| `icon` | identifiant `asset:` ou `null` | Poignée `asset:` de l’image de la relique pour son raffinement, carrée de 48 px ; comme `WarframeReward.icon`. |
| `iconPending` | booléen | Comme `WarframeReward.iconPending`. |
| `items` | liste de [`WarframeRelicItem`](#warframerelicitem) | Ce qu’elle peut donner, le plus rare d’abord, au plus 6. Source : tables de butin de Digital Extremes, sans garantie. |
| `reward` | [`WarframeRelicItem`](#warframerelicitem) ou `null` | Ce que la relique du joueur a donné à la fin ; pas ce que le joueur a choisi parmi les reliques de l’escouade, que le jeu ne dit pas. `null` avant. |

### `WarframeRelicItem`

Un objet d’une relique. `{ id, name, quantity, rarity, chance, icon, iconPending, category }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `id` | texte | Notre ID : le nom anglais de l’objet en `snake_case`. |
| `name` | texte | Son nom dans la langue du jeu, ou en anglais tant que PlayerVox OverCrow n’en a pas la traduction. |
| `quantity` | entier | Combien d’un coup. |
| `rarity` | `common` \| `uncommon` \| `rare` | `common`, `uncommon` ou `rare`. |
| `chance` | nombre ou `null` | La chance au raffinement de la relique, de 0 à 1 ; `null` quand le raffinement n’est pas connu. |
| `icon` | identifiant `asset:` ou `null` | Comme `WarframeReward.icon`. |
| `iconPending` | booléen | Comme `WarframeReward.iconPending`. |
| `category` | `relic` \| `mod` \| `resource` \| `blueprint` \| `warframe_part` \| `weapon_part` \| `arcane` \| `currency` \| `other` | Comme `WarframeReward.category`. |

### `WarframeRelicRewards`

L’écran où le joueur choisit la récompense d’une relique. PlayerVox OverCrow le donne dès qu’il a trouvé la rangée de cartes dans la fenêtre du jeu, puis met à jour le même écran à mesure qu’il les lit. `{ state, openedAt, endsAt, closedAt, cards, row }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `state` | `open` \| `closed` | `open` tant que l’écran s’affiche, puis `closed` : quand le jeu le dit, ou au plus tard 3000 ms après `endsAt` (30000 ms après `openedAt` sans lui). Un écran fermé reste jusqu’au suivant. |
| `openedAt` | entier | Quand le jeu a ouvert l’écran, en millisecondes Unix ; un nouvel écran en a un nouveau, une mise à jour du même écran le garde. |
| `endsAt` | entier ou `null` | Quand finit son compte à rebours, tel que le jeu l’a annoncé, en millisecondes Unix ; `null` tant que le jeu ne l’a pas dit. |
| `closedAt` | entier ou `null` | Quand il s’est fermé, en millisecondes Unix ; `null` tant qu’il est ouvert. |
| `cards` | liste de [`WarframeRelicCard`](#warframereliccard) | Ses cartes, de gauche à droite comme l’écran les montre : de 1 à 4. |
| `row` | [`WarframeRelicRow`](#warframerelicrow) | La largeur des cartes et l’espace entre elles. |

### `WarframeRelicCard`

Une carte de l’écran des récompenses de reliques. `{ status, item, mine }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `status` | `read` \| `reading` \| `unreadable` | `read` : son objet est connu. `reading` : pas encore, PlayerVox OverCrow la relit. `unreadable` : pas pour cet écran ; affichez-la comme telle. |
| `item` | [`WarframeRelicCardItem`](#warframereliccarditem) ou `null` | L’objet qu’elle montre, exactement quand `status` vaut `read` ; `null` sinon. Une carte lue garde son objet. |
| `mine` | booléen | `true` pour la carte de la relique du joueur : le journal du jeu nomme son objet et une carte lue le montre. Une carte au plus. |

### `WarframeRelicCardItem`

L’objet que montre une carte, parmi les récompenses des reliques du jeu. `{ id, uniqueName, name }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `id` | texte | Notre ID : le nom anglais de l’objet en `snake_case`, comme `WarframeRelicItem.id`. |
| `uniqueName` | texte | La clé de l’objet dans le jeu, telle que l’écrivent son journal et son export public (`/Lotus/StoreItems/…`), d’au plus 256 octets. |
| `name` | texte | Son nom dans la langue du jeu, tiré des données du jeu, jamais le texte lu à l’écran ; une ligne d’au plus 128 octets. |

### `WarframeRelicRow`

La rangée de cartes telle que mesurée à l’écran, en unités de l’interface du jeu : un pixel en 1080p avec l’interface à 100 %, la référence. Le pixel logique d’un widget à la demande est cette unité. `{ cardWidth, gap }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `cardWidth` | entier | La largeur d’une carte, de 160 px à 320 px (238 à la référence). |
| `gap` | entier | L’espace entre deux cartes, d’au plus 32 px (4 à la référence). |

### `WarframeModifier`

Ce qui modifie une mission. `{ id, name, stage }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `id` | `steel_path` \| `arbitration` \| `sortie` \| `archon_hunt` \| `nightmare` \| `void_storm` \| `alert` \| `lich` | Notre ID du modificateur. |
| `name` | texte | Son nom dans la langue du jeu. |
| `stage` | entier ou `null` | L’étape d’une Sortie ou d’une Chasse aux Archontes, de 1 à 3, quand PlayerVox OverCrow peut la connaître. |

### `WarframeProgress`

La progression d’une mission. `{ wave, waveEnemies, round, rewards, rotation, earned, cycle, clock, nextRewardAt, nextRewardWave }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `wave` | entier ou `null` | La vague en cours (Défense, Défense miroir). |
| `waveEnemies` | `{ total, left }` ou `null` | Les ennemis de la vague de Défense en cours ; `null` avant la première. |
| `waveEnemies.total` | entier | Les ennemis qu’a annoncés la vague. |
| `waveEnemies.left` | entier ou `null` | Ceux qui restent, comme le jeu les compte une fois tous apparus ; 0 une fois la vague nettoyée ; `null` avant. |
| `round` | entier ou `null` | Manches terminées (Interception, Perturbation). |
| `rewards` | entier | Récompenses de rotation reçues jusqu’ici. |
| `rotation` | `A` \| `B` \| `C` ou `null` | La rotation de la prochaine récompense ; `null` pour un type sans rotations ou que nous ne savons pas compter. |
| `earned` | [`WarframeEarned`](#warframeearned) | Les rotations reçues jusqu’ici. |
| `cycle` | `{ number, rotations, earned }` ou `null` | Le tour de rotations de la prochaine récompense ; `null` pour une Perturbation et un type sans rotations. |
| `cycle.number` | entier | 1 pour le premier tour. |
| `cycle.rotations` | liste de `A` \| `B` \| `C` | Ses rotations, dans l’ordre : `A`, `A`, `B`, `C` ; celles d’un Arbitrage d’abord `A`, `A`, `B`, `B`, puis `C`, `C`, `C`, `C`. |
| `cycle.earned` | entier | Combien ont été reçues. |
| `clock` | `waiting` \| `running` ou `null` | Pour un type payé au temps (Survie) : `waiting` tant que son horloge n’est pas partie, puis `running` ; `null` sinon. |
| `nextRewardAt` | entier ou `null` | Quand vient la prochaine récompense, en millisecondes Unix, pour un type payé au temps (Survie) une fois son horloge partie. |
| `nextRewardWave` | entier ou `null` | La vague de la prochaine récompense, pour un type payé aux vagues (Défense : toutes les 3 ; Défense miroir : toutes les 2). |

### `WarframeSquadMember`

Un membre de l’escouade. `{ name, you }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `name` | texte | Le pseudo du joueur, sans l’icône de plateforme. |
| `you` | booléen | Si c’est l’utilisateur. |

### `WarframeSquad`

L’escouade. `{ members }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `members` | liste de [`WarframeSquadMember`](#warframesquadmember) | Les membres, utilisateur compris, au plus 8. |

### `WarframeEidolonHunt`

Un Eidolon de la nuit. `{ eidolon, spawnedAt, weakpoints, capturedAt, killedAt, fledAt }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `eidolon` | [`WarframeName`](#warframename) ou `null` | Quel Eidolon, déduit de l’ordre de la chasse ; `null` quand on ne peut pas le savoir. |
| `spawnedAt` | entier | Quand il est apparu, en millisecondes Unix. |
| `weakpoints` | entier | Points faibles détruits. |
| `capturedAt` | entier ou `null` | Quand il a été capturé. |
| `killedAt` | entier ou `null` | Quand il a été tué. |
| `fledAt` | entier ou `null` | Quand il est parti à l’aube. |

### `WarframeEidolons`

La nuit sur les Plaines d’Eidolon. `{ night, hunts }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `night` | booléen ou `null` | S’il fait nuit sur les Plaines, tel que le joueur l’a vu en dernier ; `null` avant. |
| `hunts` | liste de [`WarframeEidolonHunt`](#warframeeidolonhunt) | Les Eidolons de la nuit, du plus ancien au plus récent, au plus 16. |

### `WarframeEvent`

Un événement Warframe ; son type dit quel état il porte. `{ seq, at, type, mission }` ou `{ seq, at, type, progress }` ou `{ seq, at, type }` ou `{ seq, at, type, eidolon }` ou `{ seq, at, type, member }` ou `{ seq, at, type, location }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `seq` | entier | Rang de l’événement dans l’abonnement, à partir de 1. |
| `at` | entier | Quand c’est arrivé dans le jeu, en millisecondes Unix. |
| `type` | `mission_selected` \| `mission_loading` \| `mission_started` \| `mission_ended` \| `mission_left` | Ce qui est arrivé. |
| `mission` | [`WarframeMission`](#warframemission) | La mission à ce moment. |

| Membre | Forme | Signification |
| --- | --- | --- |
| `seq` | entier | Rang de l’événement dans l’abonnement, à partir de 1. |
| `at` | entier | Quand c’est arrivé dans le jeu, en millisecondes Unix. |
| `type` | `wave_started` \| `reward_given` | Ce qui est arrivé. |
| `progress` | [`WarframeProgress`](#warframeprogress) | La progression à ce moment. |

| Membre | Forme | Signification |
| --- | --- | --- |
| `seq` | entier | Rang de l’événement dans l’abonnement, à partir de 1. |
| `at` | entier | Quand c’est arrivé dans le jeu, en millisecondes Unix. |
| `type` | `night_started` \| `day_started` | La nuit ou le jour a commencé sur les Plaines. |

| Membre | Forme | Signification |
| --- | --- | --- |
| `seq` | entier | Rang de l’événement dans l’abonnement, à partir de 1. |
| `at` | entier | Quand c’est arrivé dans le jeu, en millisecondes Unix. |
| `type` | `eidolon_spawned` \| `weakpoint_destroyed` \| `eidolon_captured` \| `eidolon_killed` \| `eidolon_fled` | Ce qui est arrivé. |
| `eidolon` | [`WarframeEidolonHunt`](#warframeeidolonhunt) | L’Eidolon à ce moment. |

| Membre | Forme | Signification |
| --- | --- | --- |
| `seq` | entier | Rang de l’événement dans l’abonnement, à partir de 1. |
| `at` | entier | Quand c’est arrivé dans le jeu, en millisecondes Unix. |
| `type` | `member_joined` \| `member_left` | Ce qui est arrivé. |
| `member` | [`WarframeSquadMember`](#warframesquadmember) | Qui. |

| Membre | Forme | Signification |
| --- | --- | --- |
| `seq` | entier | Rang de l’événement dans l’abonnement, à partir de 1. |
| `at` | entier | Quand c’est arrivé dans le jeu, en millisecondes Unix. |
| `type` | `location_changed` | Ce qui est arrivé. |
| `location` | [`WarframeLocation`](#warframelocation) | Le nouveau lieu. |

### `WarframeReward`

Un objet qu’un nœud peut rapporter. `{ id, name, quantity, chance, icon, iconPending, category }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `id` | texte | Notre ID : le nom anglais de l’objet en `snake_case` (`orokin_cell`). |
| `name` | texte | Son nom dans la langue du jeu, ou en anglais quand PlayerVox OverCrow n’a pas encore sa traduction ; jamais vide. |
| `quantity` | entier | Combien d’un coup. |
| `chance` | nombre | La chance, de 0 à 1 ; les entrées d’un même objet d’une table additionnées. |
| `icon` | identifiant `asset:` ou `null` | Poignée `asset:` de l’image de l’objet, tirée du Public Export de Digital Extremes, en carré de 48 px ; `null` pendant son téléchargement (`iconPending`) ou s’il n’y en a pas. |
| `iconPending` | booléen | `true` tant que `icon` est `null` pour l’instant : l’image peut encore venir. `false` sinon : `icon` donnée, ou aucune image à venir (l’objet n’en a pas, ou la source ne répond pas) ; `icon` peut encore arriver plus tard, jamais `iconPending` de nouveau. |
| `category` | `relic` \| `mod` \| `resource` \| `blueprint` \| `warframe_part` \| `weapon_part` \| `arcane` \| `currency` \| `other` | Le genre d’objet : `relic`, `mod`, `resource`, `blueprint`, `warframe_part`, `weapon_part`, `arcane`, `currency` ou `other`. |

### `WarframeRewardTable`

Une table de butin d’un nœud. `{ kind, rotation, items }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `kind` | `mission` \| `caches` \| `extra` \| `round` | `mission`, `caches`, `extra`, ou `round` (ce que donne chaque manche du Circuit). |
| `rotation` | `A` \| `B` \| `C` ou `null` | La rotation, ou `null` pour une table sans rotation. |
| `items` | liste de [`WarframeReward`](#warframereward) | Les objets, du plus rare au plus probable (à chance égale, par nom anglais), 64 au plus. |

### `WarframeRewards`

Ce qu’une mission peut rapporter. `{ source, tables }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `source` | `node` \| `arbitration` \| `sortie` \| `nightmare` \| `circuit` | À qui sont les tables : `node`, ou les tables propres qui remplacent celles d’un nœud : `arbitration` (celle de tout Arbitrage), `nightmare` (la récompense d’une mission Cauchemar, une fois, la rotation de sa planète), `sortie` (celle d’une Sortie, après sa troisième mission), `circuit` (celle d’une manche du Circuit, sans rotations). |
| `tables` | liste de [`WarframeRewardTable`](#warframerewardtable) | Les tables, au plus 9. Source : les tables de butin de Digital Extremes, sans garantie. |

### `WarframeWorldMission`

Une mission de la Sortie ou de la Chasse aux Archontes. `{ node, planet, type, modifier, typeAtLoading }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `node` | [`WarframeNode`](#warframenode) | Le nœud. |
| `planet` | [`WarframeName`](#warframename) ou `null` | Sa planète ou sa région. |
| `type` | [`WarframeName`](#warframename) ou `null` | Le type de mission. |
| `modifier` | [`WarframeName`](#warframename) ou `null` | La condition d’une mission de Sortie ; `null` sinon. |
| `typeAtLoading` | booléen | `true` quand le jeu remplace le type publié de cette mission : `type` vaut `null` jusqu’à son chargement dans cette session, puis le type choisi par le jeu. |

### `WarframeCycle`

Le cycle d’un monde ouvert. `{ state, endsAt }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `state` | [`WarframeName`](#warframename) | Jour ou nuit (Cetus), chaud ou froid (Vallée Orbis), Fass ou Vome (Puy de Cambion). |
| `endsAt` | entier | Quand il change, en millisecondes Unix. |

### `WarframeCircuitReward`

Un objet que donne un palier du Circuit pour un choix de la semaine. `{ part, id, name, icon, iconPending }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `part` | `neuroptics` \| `chassis` \| `systems` \| `blueprint` \| `incarnon` | Ce que c’est : `neuroptics`, `chassis` ou `systems` (le plan d’une pièce de Warframe), `blueprint` (le plan de la Warframe elle-même) ou `incarnon` (l’adaptateur Incarnon Genesis d’une arme). |
| `id` | texte | Notre ID : le nom anglais de l’objet en `snake_case` (`titania_neuroptics_blueprint`). |
| `name` | texte | Son nom dans la langue du jeu, ou en anglais quand l’export n’a pas de traduction ; jamais vide. |
| `icon` | identifiant `asset:` ou `null` | Poignée `asset:` de son image, carrée de 48 px ; comme `WarframeReward.icon`. |
| `iconPending` | booléen | Comme `WarframeReward.iconPending`. |

### `WarframeCircuitChoice`

Une Warframe ou une arme que le Circuit propose cette semaine. `{ id, name, rewards }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `id` | texte | Notre ID stable, en `snake_case` : le nom anglais que donne l’état du monde. |
| `name` | texte ou `null` | Son nom dans la langue du jeu, sur une ligne d’au plus 128 octets. |
| `rewards` | liste de [`WarframeCircuitReward`](#warframecircuitreward) | Ce que donnent ses paliers, d’après l’export public de Digital Extremes, au plus 4 : les plans des Neuroptiques, du Châssis et des Systèmes d’une Warframe et son plan ; l’adaptateur Incarnon Genesis d’une arme. Un objet que l’export ne donne pas avec certitude est laissé de côté, comme l’augment du palier 7, que l’export ne nomme pas ; le palier de chacun est celui du jeu, il n’est pas donné. |

### `WarframeWorld`

Le monde de Warframe du jour et de la semaine. `{ updatedAt, sortie, archonHunt, fissures, cycles, resets, voidTrader, circuit, nightwave }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `updatedAt` | entier | Quand PlayerVox OverCrow l’a lu pour la dernière fois, en millisecondes Unix. |
| `sortie` | `{ boss, faction, endsAt, missions }` ou `null` | La Sortie du jour. |
| `sortie.boss` | [`WarframeName`](#warframename) | Le boss. |
| `sortie.faction` | [`WarframeName`](#warframename) ou `null` | Sa faction. |
| `sortie.endsAt` | entier | Quand elle se termine. |
| `sortie.missions` | liste de [`WarframeWorldMission`](#warframeworldmission) | Ses missions, dans l’ordre. |
| `archonHunt` | `{ boss, endsAt, missions, shard }` ou `null` | La Chasse aux Archontes de la semaine. |
| `archonHunt.boss` | [`WarframeName`](#warframename) | L’Archonte. |
| `archonHunt.endsAt` | entier | Quand elle se termine. |
| `archonHunt.missions` | liste de [`WarframeWorldMission`](#warframeworldmission) | Ses missions, dans l’ordre. |
| `archonHunt.shard` | `{ id, name, icon, iconPending }` ou `null` | Le Fragment d’Archonte qu’elle donne ; s’il est amélioré se tire à la récompense et n’est jamais connu avant. `null` pour un Archonte que PlayerVox OverCrow ne connaît pas. |
| `archonHunt.shard.id` | `azure` \| `crimson` \| `amber` | `azure`, `crimson` ou `amber`. |
| `archonHunt.shard.name` | texte | Son nom dans la langue du jeu. |
| `archonHunt.shard.icon` | identifiant `asset:` ou `null` | Poignée `asset:` de son image, carrée de 48 px ; comme `WarframeReward.icon`. |
| `archonHunt.shard.iconPending` | booléen | Comme `WarframeReward.iconPending`. |
| `fissures` | liste de `{ node, planet, type, era, steelPath, voidStorm, endsAt }` | Les Fissures du Néant ouvertes, les plus proches de leur fermeture d’abord, au plus 64. |
| `cycles` | `{ cetus, vallis, cambion }` | Les cycles des mondes ouverts ; `null` pour un cycle que PlayerVox OverCrow ne peut pas connaître. |
| `cycles.cetus` | [`WarframeCycle`](#warframecycle) ou `null` | Le jour et la nuit à Cetus et sur les Plaines. |
| `cycles.vallis` | [`WarframeCycle`](#warframecycle) ou `null` | Le chaud et le froid dans la Vallée Orbis. |
| `cycles.cambion` | [`WarframeCycle`](#warframecycle) ou `null` | Fass et Vome dans le Puy de Cambion. |
| `resets` | `{ daily, weekly }` | Les prochaines réinitialisations. |
| `resets.daily` | entier | La prochaine réinitialisation quotidienne, 00:00 UTC, en millisecondes Unix. |
| `resets.weekly` | entier | La prochaine réinitialisation hebdomadaire, lundi 00:00 UTC. |
| `voidTrader` | `{ arrivesAt, leavesAt, relay }` ou `null` | La prochaine visite de Baro Ki’Teer, ou celle en cours. |
| `voidTrader.arrivesAt` | entier | Quand il arrive. |
| `voidTrader.leavesAt` | entier | Quand il repart. |
| `voidTrader.relay` | [`WarframeName`](#warframename) ou `null` | Où il vient. |
| `circuit` | `{ normal, steelPath, picked }` ou `null` | Les récompenses du Circuit de la semaine, quand l’état du monde les donne. |
| `circuit.normal` | liste de [`WarframeCircuitChoice`](#warframecircuitchoice) | Les récompenses de la semaine. |
| `circuit.steelPath` | liste de [`WarframeCircuitChoice`](#warframecircuitchoice) | Les récompenses de la Route de l’Acier de la semaine. |
| `circuit.picked` | `{ normal, steelPath }` | Ce que le joueur a choisi pour la semaine ; vide tant que cette session du jeu ne l’a pas montré. |
| `circuit.picked.normal` | liste de textes | Les ID de `normal` choisis par le joueur, tels que cette session du jeu les a montrés. |
| `circuit.picked.steelPath` | liste de textes | Les ID de `steelPath` choisis par le joueur, tels que cette session du jeu les a montrés. |
| `nightwave` | `{ endsAt, challenges }` ou `null` | La saison en cours des Ondes Nocturnes, quand le world state la donne. |
| `nightwave.endsAt` | entier | Quand la saison se termine. |
| `nightwave.challenges` | liste de `{ id, name, kind, standing, endsAt, progressed, completed, description }` | Les défis en cours, ceux du jour d’abord, au plus 16. |

### `Poe2Events`

Les builds et les passifs pris de Path of Exile 2, pour les fonctionnalités que le widget liste. Lus que le jeu tourne ou non. `{ playing, features, info }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `playing` | booléen | Si Path of Exile 2 est le jeu actif dans PlayerVox OverCrow ; toujours `false` pour le client autonome, qu’il ne reconnaît pas : ne faites jamais dépendre ce que le widget montre de ce membre. |
| `features` | `Poe2Features` | Le statut de chaque fonctionnalité. |
| `info` | `Poe2Info` | L’état de chaque fonctionnalité que le widget suit. |

### `Poe2Features`

Le statut de chaque fonctionnalité Path of Exile 2 : `absent` tant que le jeu, son dossier des builds ou son journal n’est pas trouvé sur ce PC (le jeu crée le dossier des builds à son premier lancement : `openBuildsFolder` échoue alors avec `unavailable`), `unavailable` quand il est trouvé mais illisible. `{ builds, passives }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `builds` | `available` \| `unavailable` \| `absent` \| `undeclared` | `available`, `unavailable`, `absent` ou `undeclared`. |
| `passives` | `available` \| `unavailable` \| `absent` \| `undeclared` | `available`, `unavailable`, `absent` ou `undeclared`. |

### `Poe2Info`

L’état de chaque fonctionnalité Path of Exile 2 que le widget suit, `null` pour les autres et tant que rien n’est connu. `{ builds, build, taken }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `builds` | `Poe2Builds` ou `null` | Les builds du dossier des builds (`poe2.builds`). |
| `build` | `Poe2Build` ou `null` | Le build que l’abonnement nomme avec `build`, ou le premier de la liste quand il n’en nomme aucun ou un qui n’est plus là ; `null` sans aucun build (`poe2.builds`). |
| `taken` | `Poe2Taken` ou `null` | Les passifs pris (`poe2.passives`). |

### `Poe2Builds`

Les builds du dossier des builds du jeu. `{ list, more, unreadable }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `list` | liste de `Poe2BuildSummary` | Les builds, par nom, au plus 64. |
| `more` | entier | Les builds laissés hors de `list`. |
| `unreadable` | entier | Les fichiers de build que PlayerVox OverCrow n’a pas pu lire. |

### `Poe2BuildSummary`

Un build de la liste. `{ id, name, author, ascendancy, updatedAt }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `id` | texte | ID opaque du build, stable tant que son fichier garde son nom ; donnez-le à `gameEvents.poe2.subscribe` pour le montrer. |
| `name` | texte | Son nom, tel que l’auteur l’a écrit ; vide quand le fichier n’en a pas. |
| `author` | texte ou `null` | Son auteur. |
| `ascendancy` | `Poe2Ascendancy` ou `null` | Son ascendance, `null` quand le fichier n’en nomme aucune que l’arbre des passifs connaît. |
| `updatedAt` | entier | La dernière modification de son fichier, en millisecondes Unix. |

### `Poe2Ascendancy`

L’ascendance d’un build. `{ id, name, class, portrait, portraitPending }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `id` | texte | L’ID du jeu (`Warrior1`). |
| `name` | texte | Son nom (`Titan`) ; celui de la classe pour une ascendance que l’arbre des passifs ne nomme pas. |
| `class` | texte | Sa classe (`Warrior`). |
| `portrait` | identifiant `asset:` ou `null` | Poignée `asset:` du visage du personnage, tirée de l’arbre des passifs officiel, en carré de 96 px ; l’image de la classe quand l’arbre n’en a pas pour l’ascendance ; `null` tant que PlayerVox OverCrow n’en a pas. |
| `portraitPending` | booléen | `true` pendant que PlayerVox OverCrow obtient le portrait. |

### `Poe2Build`

Un build prêt à afficher. `{ id, name, author, ascendancy, updatedAt, pageSite, description, tree, points, unknown, truncated, steps, gems, slots }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `id` | texte | ID opaque du build, stable tant que son fichier garde son nom ; donnez-le à `gameEvents.poe2.subscribe` pour le montrer. |
| `name` | texte | Son nom, tel que l’auteur l’a écrit ; vide quand le fichier n’en a pas. |
| `author` | texte ou `null` | Son auteur. |
| `ascendancy` | `Poe2Ascendancy` ou `null` | Son ascendance, `null` quand le fichier n’en nomme aucune que l’arbre des passifs connaît. |
| `updatedAt` | entier | La dernière modification de son fichier, en millisecondes Unix. |
| `pageSite` | texte ou `null` | Le site de la page du build, un nom d’hôte (`builds.example`) d’au plus 64 octets, pour `gameEvents.poe2.openBuildPage` ; `null` quand le fichier n’indique aucune page que PlayerVox OverCrow ouvre. Montrez-le en entier là où l’utilisateur clique : c’est là que le clic mène. Jamais l’adresse de la page. |
| `description` | `Poe2Note` ou `null` | La description du build. |
| `tree` | `ready` \| `pending` \| `unavailable` | `ready` avec l’arbre des passifs officiel, `pending` pendant que PlayerVox OverCrow l’obtient, `unavailable` quand il ne le peut pas : `steps` est alors vide, le reste est là. |
| `points` | entier | Les passifs distincts du build que l’arbre des passifs connaît. |
| `unknown` | entier | Les passifs du build que l’arbre des passifs n’a plus (un vieux build), laissés hors de `steps`. |
| `truncated` | booléen | `true` quand une borne a laissé quelque chose du fichier de côté. |
| `steps` | liste de `Poe2Step` | Les passifs dans l’ordre où les prendre : chaque passif nommé dans l’ordre du fichier, avec les petits passifs sur le chemin. |
| `gems` | liste de `Poe2Gem` | Les gemmes de compétence, dans l’ordre du fichier, au plus 32. |
| `slots` | liste de `Poe2Slot` | Les conseils d’objets, dans l’ordre du fichier, au plus 64. |

### `Poe2Step`

Une étape d’un build. `{ passive, path }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `passive` | `Poe2Passive` ou `null` | Le passif nommé de l’étape : notable, clé de voûte, châsse de joyau ou notable d’ascendance ; `null` pour la dernière étape, les petits passifs restants. |
| `path` | liste de `Poe2Passive` | Les petits passifs à prendre avant lui, dans l’ordre. |

### `Poe2Passive`

Un passif d’un build. `{ id, name, kind, stats, note, levels, weaponSet, icon, frame }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `id` | texte | Son ID dans l’arbre des passifs (`strength89`), comme dans `Poe2Taken`. |
| `name` | texte | Son nom dans l’arbre des passifs. |
| `kind` | `small` \| `attribute` \| `notable` \| `keystone` \| `jewel` \| `ascendancy_small` \| `ascendancy_notable` | Ce qu’il est. |
| `stats` | liste de textes | Ses effets, un par ligne, sans le balisage du jeu, au plus 8. |
| `note` | `Poe2Note` ou `null` | La note de l’auteur. |
| `levels` | `Poe2Levels` ou `null` | Les niveaux où l’auteur le prend. |
| `weaponSet` | entier ou `null` | Le jeu d’armes pour lequel il est pris, de 0 à 2, comme le dit le fichier. |
| `icon` | identifiant `asset:` ou `null` | Poignée `asset:` de son image, tirée de l’arbre des passifs officiel, à sa taille (34, 49 ou 68 px) ; `null` pour une châsse de joyau et tant que PlayerVox OverCrow n’en a pas. |
| `frame` | `Poe2Frame` | Les cadres du jeu pour son type. |

### `Poe2Frame`

Les cadres d’un passif, tirés de l’arbre des passifs officiel, à leur taille, l’icône centrée dessus ; chacun `null` tant que PlayerVox OverCrow n’en a pas. `{ allocated, canAllocate, unallocated }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `allocated` | identifiant `asset:` ou `null` | Poignée `asset:` du cadre d’un passif pris. |
| `canAllocate` | identifiant `asset:` ou `null` | D’un passif qui peut être pris ensuite. |
| `unallocated` | identifiant `asset:` ou `null` | D’un passif non pris. |

### `Poe2Gem`

Une gemme de compétence d’un build. `{ id, name, hint, icon, iconPending, levels, note, supports }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `id` | texte | L’ID d’objet du jeu. |
| `name` | texte ou `null` | Son nom, tiré des fichiers du jeu (export de RePoE) ; `null` quand l’export ne l’a pas. |
| `hint` | texte | Des mots lus dans son ID (`SupportGemFastForward` donne `Fast Forward`) : jamais son vrai nom, seulement un indice pour une gemme sans `name`. |
| `icon` | identifiant `asset:` ou `null` | Poignée `asset:` de son image, tirée des fichiers du jeu (export de RePoE), en carré de 64 px ; `null` tant que PlayerVox OverCrow n’en a pas, ou quand le jeu n’a pas d’image pour elle. |
| `iconPending` | booléen | `true` pendant que PlayerVox OverCrow obtient l’image. |
| `levels` | `Poe2Levels` ou `null` | Les niveaux où l’auteur l’utilise. |
| `note` | `Poe2Note` ou `null` | La note de l’auteur. |
| `supports` | liste de `Poe2Support` | Ses gemmes de soutien, au plus 12. |

### `Poe2Support`

Une gemme de soutien d’une gemme de compétence. `{ id, name, hint, icon, iconPending, levels, note }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `id` | texte | L’ID d’objet du jeu. |
| `name` | texte ou `null` | Son nom, tiré des fichiers du jeu (export de RePoE) ; `null` quand l’export ne l’a pas. |
| `hint` | texte | Des mots lus dans son ID (`SupportGemFastForward` donne `Fast Forward`) : jamais son vrai nom, seulement un indice pour une gemme sans `name`. |
| `icon` | identifiant `asset:` ou `null` | Poignée `asset:` de son image, tirée des fichiers du jeu (export de RePoE), en carré de 64 px ; `null` tant que PlayerVox OverCrow n’en a pas, ou quand le jeu n’a pas d’image pour elle. |
| `iconPending` | booléen | `true` pendant que PlayerVox OverCrow obtient l’image. |
| `levels` | `Poe2Levels` ou `null` | Les niveaux où l’auteur l’utilise. |
| `note` | `Poe2Note` ou `null` | La note de l’auteur. |

### `Poe2Slot`

Un conseil d’objet d’un build. `{ slot, index, x, y, levels, unique, note }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `slot` | `weapon` \| `offhand` \| `helmet` \| `body` \| `gloves` \| `boots` \| `amulet` \| `ring` \| `belt` \| `flask` \| `charm` \| `other` | L’emplacement d’inventaire. |
| `index` | entier | Son numéro tel que le jeu le compte : 2 pour l’arme du second jeu d’armes ou le second anneau. |
| `x` | entier | Sa colonne, comme le dit le fichier (flacons, charmes). |
| `y` | entier | Sa ligne. |
| `levels` | `Poe2Levels` ou `null` | Les niveaux auxquels le conseil s’applique. |
| `unique` | texte ou `null` | L’objet unique que l’auteur suggère, par son nom. |
| `note` | `Poe2Note` ou `null` | La note de l’auteur. |

### `Poe2Levels`

Une plage de niveaux du personnage. `{ min, max }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `min` | entier | À partir de ce niveau. |
| `max` | entier | Jusqu’à ce niveau ; 100 quand le fichier ne donne que le premier. |

### `Poe2Note`

Une note de l’auteur d’un build, le balisage du jeu devenu des segments. `{ lines, truncated }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `lines` | liste de listes de `Poe2Segment` | Ses lignes, chacune une liste de segments, au plus 32 et 64 en tout. |
| `truncated` | booléen | `true` quand une borne l’a coupée. |

### `Poe2Segment`

Un morceau de texte d’un seul style. `{ text, colour, bold, italic }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `text` | texte | Son texte. |
| `colour` | `red` \| `orange` \| `yellow` \| `green` \| `blue` \| `indigo` \| `violet` \| `black` \| `white` \| `grey` \| `bronze` \| `silver` \| `gold` \| `unique` ou `Poe2Rgb` ou `null` | Une couleur du balisage du jeu, par son nom, ou la couleur exacte d’un `rgb(…)` ; `null` pour la couleur du texte. |
| `bold` | booléen | Gras. |
| `italic` | booléen | Italique. |

### `Poe2Rgb`

Une couleur exacte. `{ r, g, b }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `r` | entier | Rouge, de 0 à 255. |
| `g` | entier | Vert, de 0 à 255. |
| `b` | entier | Bleu, de 0 à 255. |

### `Poe2Taken`

Les passifs pris, d’après tout le journal du jeu : le journal ne nomme pas le personnage, donc tous les personnages du PC sont mêlés. Un widget les compare au build qu’il montre et garde les corrections du joueur dans son stockage. `{ passives, more }`

| Membre | Forme | Signification |
| --- | --- | --- |
| `passives` | liste de `{ id, allocations }` | Les passifs pris plus de fois que remboursés, par ID, au plus 2048. |
| `more` | entier | Les passifs pris laissés hors de `passives`. |
<!-- /generated:result-shapes -->
