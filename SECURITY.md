# Security and privacy

Cue processes microphone audio in memory on the Mac. The reader stores the current script and settings in local browser or WebKit storage. Anyone with access to that profile may read them. The Mac remote and microphone connections use loopback.

Wireless display is optional. The private link grants read access to the script and edit previews. It can be used by another device until sharing ends. Cue listens on the Mac’s private network addresses, only while sharing. Traffic on port 8770 is unencrypted.

**Allow iPad remote control** is off by default and is not saved. While it is on, anyone with the link can move through the script and pause or resume following. They cannot change the script, apply edits or reach the microphone. The local server and the reader both check the setting.

The reader page keeps the link’s key in memory, so it can resume the same link after the local server restarts. The key is gone once you stop sharing or close or reload the reader. Only share on a trusted network. Avoid sharing confidential scripts over Wi-Fi. Stop sharing from the iPad menu or close the reader to invalidate the link.

Please report suspected vulnerabilities privately to the maintainer through GitHub private vulnerability reporting if enabled. Otherwise, open a public issue asking for a private contact without disclosing the vulnerability. Never include real scripts, QR codes, or pairing links.
