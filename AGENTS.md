# Arbeitsregeln für Codex

- Antworte auf Deutsch. Lies README.md und die zum Auftrag passenden Dateien in docs/. Maßgeblich ist der konkrete Arbeitsauftrag.
- Prüfe Git-Status und lokale Versionen vor Änderungen. Bewahre laufende Arbeiten. Entwickle in firewall-manager/. Nutze ../luci, ../firewall4 und ../openwrt als Referenz. Baue nur in einem dafür vorgesehenen Buildbaum. Keine automatischen Commits oder Pushes.
- Nutze die LuCI-Konventionen des tatsächlich eingebundenen Feeds. Vergleiche bei Abweichungen dessen Stand mit dem Referenzklon. Dokumentiere die getesteten Revisionen. Keine Änderungen an der Standard-App.
- Native LuCI-JavaScript-Views, übersetzbare Texte, deutsche und englische Darstellung. Keine externen Webdienste, CDNs oder Python-Abhängigkeiten auf dem Router. Unvertrauenswürdige Werte als Text rendern. Minimale rpcd-ACLs.
- Bis einschließlich 0.3 ausschließlich lesen. Später nur ausdrücklich ausgewählte Änderungen über den LuCI-UCI-Ablauf vormerken. Keine direkten Shellbefehle aus Formulardaten, kein automatisches Anwenden beim Öffnen, kein Neustart der Firewall außerhalb des vorgesehenen Ablaufs.
- Vorlagen kopieren. Fremde Regeln und unbekannte Optionen erhalten. Änderungen an Vorlagen und Deinstallation dürfen bestehende Firewallregeln nicht verändern.
- Nur isolierte Testsysteme verwenden. Keine Produktivgeräte kontaktieren. Keine echten Konfigurationen, Zugangsdaten oder Images einchecken.
- Nach Änderungen Katalogtests und passende Pakettests ausführen. Melde tatsächliche Ergebnisse, offene Tests, betroffene Dateien und nächste Schritte. Ein erfolgreicher Katalogtest belegt keinen erfolgreichen Paketbuild.
- hole dir regelmäßig informationen über allgemeine programmiergrundsätze und regeln für openwrt und luci. stelle sicher dass der von dir erzeugte code diese regeln einhält. korrigiere bei bedarf bereits vorhandenen code, so dass diese standards erreicht werden.
- weise in der Dokumentation, aber auch auf der Konfigurationsseite dezent darauf hin, dass dieses Modul mit Vibecoding erstellt wurde.
