# Jenkins-Build für den Firewall Manager

Beide Varianten verwenden `tools/ci-build`. Der Job benötigt einen eigenen, frischen Arbeitsbereich für vertrauenswürdige Quellen. Er baut nur die LuCI-Pakete. Er veröffentlicht keine Pakete und hat keine Verbindung zu Routern.

## Vorbereitung des Agenten

Auf dem Manjaro-Buildhost die [Laborvoraussetzungen](labor.md) herstellen. Der Host benötigt die Werkzeuge aus `tools/lab-host`, die mit `tools/lab-download` geladenen Dateien und vollständige Referenzklone. Auf dem Agenten müssen zwei absolute Pfade verfügbar sein.

| Variable | Inhalt |
|---|---|
| `FM_REFERENCES` | Gemeinsames Elternverzeichnis der Git-Klone `openwrt` und `luci` |
| `FM_CACHE` | Vorbereitetes Labor außerhalb des Jenkins-Arbeitsbereichs mit `host/`, `downloads/` und optional `sdk/dl/` |

Der Build prüft das SDK und die zugehörigen Eingaben gegen `tools/lab.sha256`. Er entpackt das SDK neu. `tools/lab-setup` exportiert mit `git archive` genau die in `feeds.conf.default` genannten Revisionen. Für 25.12.7 sind das OpenWrt `9b2171e9c4934faed2e074f9075c26686b55b505` und LuCI `4574ce50db23612dffab7edd4ea2c3ac4bdc72c6`. Der Stand der ausgecheckten Referenzzweige ist dafür unerheblich. Bei fehlenden Quellarchiven kann der SDK-Build Netzwerkzugriff benötigen.

## Pipeline aus der Versionsverwaltung

Auf einem Jenkins-Agenten mit Label `openwrt-lab` beide Variablen setzen. Einen Pipeline-Job aus der Versionsverwaltung mit Git, Declarative Pipeline und dem [Jenkinsfile](../Jenkinsfile) im Projektstamm verwenden. Der Job leert seinen eigenen Arbeitsbereich vor dem Checkout. Dort keine anderen Daten und insbesondere keinen Laborspeicher ablegen. Die Pipeline zeichnet die ausgecheckte Revision auf, sperrt parallele Ausführungen desselben Jobs und begrenzt die Laufzeit auf 60 Minuten.

## Lokaler Jenkins-Lauf

`tools/jenkins-local` startet einen einmaligen Freestyle-Job mit Jenkins Core. Die Routine legt ein eigenes Jenkins-Home unter `.lab/` an und verwendet einen privaten Unix-Socket ohne HTTP-Port. Es werden keine Einstellungen eines vorhandenen Jenkins geändert. Java und eine lokale Jenkins-WAR werden vorausgesetzt. Für den Test wurden Jenkins 2.594 und OpenJDK 21 verwendet. Bei der üblichen Laborstruktur genügen die Standardwerte für die beiden Pfade.

```bash
export JAVA_HOME=/absoluter/pfad/zum/jdk
export JENKINS_WAR=/absoluter/pfad/zu/jenkins.war
tools/jenkins-local HEAD
```

Statt HEAD lässt sich eine konkrete Revision angeben. Für den noch nicht committeten Entwicklungsstand eignet sich `tools/jenkins-local --snapshot`. Dabei werden auch nicht ignorierte neue Dateien in den ausgewählten Quellverzeichnissen übernommen. Vorab `git status` prüfen. Der Snapshot wird ausdrücklich als solcher gekennzeichnet. Die lokale Variante prüft den eigentlichen Jenkins-Job und das gemeinsame Buildskript. Sie führt die Declarative-Pipeline-Syntax und den SCM-Checkout des Jenkinsfile nicht aus.

## Ergebnisse

Nach den Offline-Tests baut das SDK die Anwendung und das deutsche Sprachpaket. Fehler bei den Tests, beim Paketbau, bei der Größenprüfung, beim Signieren oder beim Prüfen der Signaturen brechen den Job ab. Die Testschlüssel entstehen pro Arbeitsbereich neu. Archiviert werden aus `.lab/artifacts/` nur die beiden APKs, der öffentliche Prüfschlüssel, Größenbericht, Feedstände, Revisionshinweis, Quellprüfsummen, die Projektlizenz und `SHA256SUMS`. Private Schlüssel, SDK und Images gehören nicht ins Artefaktarchiv.

Im heruntergeladenen Artefaktordner `sha256sum -c SHA256SUMS` ausführen. Für den Quellvergleich im passenden Checkout `sha256sum -c /pfad/zum/archiv/sources.sha256` verwenden. Die Signaturen sind Laborsignaturen. Die [VM-Abnahme](labor.md) und der [WR3000-Imagevergleich](wr3000.md) sind getrennte Prüfungen.

Für die Prüfung der Testsignaturen im entpackten Archiv den **absoluten** Pfad zum Schlüsselverzeichnis verwenden. Das SDK-Werkzeug löste einen relativen Pfad bei der Abnahme nicht wie erwartet auf. Beispiel aus dem Projektstamm mit vorbereitetem Labor und dem entpackten Archiv in `.lab/rc-test`.

```bash
archive="$PWD/.lab/rc-test"
(cd "$archive" && sha256sum -c SHA256SUMS)
.lab/sdk/staging_dir/host/bin/apk --keys-dir "$archive" verify "$archive"/*.apk
sha256sum -c "$archive/sources.sha256"
```

Der mitgelieferte öffentliche Testschlüssel dient dem Vergleich mit dem Laborbuild. Er stellt keine unabhängige Bestätigung der Herkunft eines extern bezogenen Archivs dar.
