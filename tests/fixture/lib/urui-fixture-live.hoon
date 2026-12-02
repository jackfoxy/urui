::  Browser assets for the live preview's fixture.
::
::  One `live` store, `note`, whose md and txt tabs preview in the result
::  pane over the app's own content there, and whose hoon tabs, with no
::  previewer, leave that content showing.  The file wire renders
::  Markdown, so a live md preview asks it.  Named after nothing real,
::  like urui-fixture-docs beside it.
::
/-  urui
/+  shell=urui-shell, ucss=urui-css, ujs=urui-js
/+  ucfg=urui-config, uace=urui-ace
|%
::
++  note-files
  ^-  files:urui
  :*  url='/apps/urui-fixture/files'
      :~  :*  name=%note
              noun='Note'
              untitled='note'
              starter=''
              ~[[/notes ~[%md %txt %hoon] ~ &]]
              preview=~
              actions=~[%open %save %save-as]
              refs=|
              share=~
              :~  [%md 'Markdown' '# New note']
                  [%txt 'Text' 'plain']
                  [%hoon 'Hoon' '~']
              ==
              modes=~
              live=&
      ==  ==
      ~[[view=%note-files store=%note scopes=~]]
  ==
::
++  identity
  ^-  app-id:urui
  :*  name=%urui-fixture
      title='urui live fixture'
      base='/apps/urui-fixture'
      storage-key='urui-fixture-live.session.v1'
      storage-version=1
  ==
::
++  numbers
  ::  a short render debounce, so a scenario waits milliseconds
  ^-  limits:urui
  :*  render-debounce=5
      save-debounce=150
      min-explorer=180
      divider=10
      pane-min=25
      pane-max=70
      max-source=262.144
  ==
::
++  ace
  ^-  ace-spec:urui
  :*  base='/apps/urui-fixture/ace'
      global='uruiFixtureAceAssets'
      version='1.44.0'
      mode='ace/mode/text'
      light='ace/theme/github'
      dark='ace/theme/monokai'
      ~
      use-worker=|
  ==
::
++  record-slots
  ^-  (list slot:urui)
  :~  ['noteTabs' %urui %tabs `%note]
      ['activeNoteId' %urui %active `%note]
      ['nextNote' %urui %next `%note]
      ['fileTrees' %urui %record ~]
      ['explorerView' %urui %scalar ~]
  ==
::
++  config
  ^-  app-config:urui
  %*  .  *app-config:urui
    app-id     identity
    limits     numbers
    slots      record-slots
    ace-spec   ace
    files      `note-files
  ==
::
++  pinned
  |=  [name=@tas item=band-item:urui]
  ^-  band:urui
  [name [key=~ open=& label=''] item]
::
++  reference-pane
  ^-  pane:urui
  :*  role=%reference
      id='explorer'
      label='Live fixture explorer'
      mode=%read-only
      kind=~
      :~  %+  pinned  %tabs
          :-  %tabs
          :~  :*  name=%view
                  label='Live fixture explorer'
                  source=%views
                  kind=~
                  fixed=~[[%note-files 'Notes']]
                  add=~
                  close=|
                  reorder=&
              ==
          ==
          (pinned %body [%panel 'explorer-body' ~ ~])
      ==
  ==
::
++  editor-pane
  ^-  pane:urui
  :*  role=%editor
      id='editor-pane'
      label='Note editor'
      mode=%read-write
      kind=~
      :~  %+  pinned  %tabs
          :-  %tabs
          :~  :*  name=%document
                  label='Notes'
                  source=%documents
                  kind=`%note
                  fixed=~
                  add=`'New note'
                  close=&
                  reorder=&
              ==
          ==
          (pinned %head [%heading `'Note' ~ ~])
          %+  pinned  %body
          [%panel 'editor-body' `['note-editor' 'Note source' ''] ~]
      ==
  ==
::
++  result-pane
  ::  The app's own content, which a live preview covers.
  ^-  pane:urui
  :*  role=%result
      id='result-pane'
      label='Live fixture result'
      mode=%read-only
      kind=~
      :~  (pinned %head [%heading `'Result' ~ ~])
          %+  pinned  %body
          :*  %panel  'result-body'  ~
              :~  ;p#live-app-content: The app's result
              ==
          ==
      ==
  ==
::
++  spec
  ^-  shell-spec:urui
  :*  config
      ~[;h1.app-title:"urui live fixture"]
      ~
      [reference-pane editor-pane result-pane]
      help=~
      dialogs=~
      styles=~['/apps/urui-fixture/app.css']
      :~  '/apps/urui-fixture/ace/ace.js'
          '/apps/urui-fixture/ace/config.js'
          '/apps/urui-fixture/app.js'
      ==
      head=~
      settings=~
  ==
::
++  page
  ^-  @t
  (crip (en-xml:html (build:shell spec)))
::
++  css
  ^-  @t
  %-  compose:ucss
  :~  %tokens  %controls  %shell  %explorer
      %tabs  %dialogs  %responsive
  ==
::
++  javascript
  ^-  @t
  %+  rap  3
  :~  (emit:ucfg spec)
      core:ujs
      app-js
  ==
::
++  ace-config-js
  ^-  @t
  (config-js:uace ace)
::
++  app-js
  ::  `previewing` is logged for the scenarios as [on, mark].
  ^-  @t
  '''
  (() => {
    const previewing = [];
    const runtime = window.urui.runtime({documents: {note: {
      previewing: (on, tab) => {
        previewing.push([on, tab?.path ? tab.path.at(-1) : tab?.mark]);
      }
    }}});
    runtime.wire();
    runtime.session.load();
    runtime.documents.start();
    window.urui.boot({});
    window.uruiLiveFixture = {ready: true, runtime, previewing};
  })();
  '''
--
