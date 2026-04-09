# Filepicker appShare

This repository is a demo of an interapp communication called "appshare" which allows sending or receiving a file using postMessage between apps.

## What does it do

Implement an appshare protocol in appshare directory:

* appshare-protocol.js Post Message data exchange
* appshare-sharepopup.js Generic Share File popup
* appshare-importpopup.js Generic Import File popup

### Bonus

* appshare-menu.js Generic implement of a cross app menu

## Apps

3 fake apps are developped as a demo:

* CryptPad: a drive (showing this could work with e2ee): http://localhost:7001
* Webmail: a mail app to write emails: http://localhost:7002
* XWiki: a wiki that can store wiki pages and attachments: http://localhost:7003

## General principles

* Each app declares it's capacity in appshare.json
* A framework is provided to help implementation
* Each app will need to know apps and load their appshare.json to provide it to the framework
* Communication between apps is through postMessage fully client side
* Each app is responsible for it's own authentication
* Apps will be responsible for the UI to choose folder or files in their app

## Integration in the app

Each app provides an appshare.json file to describe it's capabilities

```
{
  "appId": "xwiki",
  "name": "XWiki",
  "protocol": "AppShare/1.0",
  "appPath": "http://localhost:7003/",
  "shareEntry": "share.html",
  "roles": [
    "receiver",
    "source"
  ],
  "messages": {
    "send": [
      "ready",
      "ack",
      "file-response",
      "file-not-found"
    ],
    "receive": [
      "shared-message",
      "file-request"
    ]
  },
  "shareFormats": [
    "Link",
    "Original File",
    "File as PDF"
  ],
  "acceptFormats": [
    "Link",
    "Original File",
    "File as PDF"
  ],
  "receiverActions": {
    "link": [
      "Append to page"
    ],
    "txt": [
      "Create page",
      "Append to page",
      "Replace Page",
      "Attach to page"
    ],
    "other": [
      "Attach to existing page",
      "Append as viewer to existing page",
      "Attach to new page",
      "Append as viewer macro to new page"
    ]
  },
  "sourceItems": [
    "xwiki-001",
    "xwiki-002"
  ],
  "sourceExportFormats": {
    "link": [
      "Link"
    ],
    "file": [
      "Wiki Syntax",
      "HTML",
      "Original File",
      "Export from PDF"
    ]
  },
  "url": "http://localhost:7003",
  "selectEntry": "select.html"
}
```
