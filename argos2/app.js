// Generado por scripts/argos2-build.js a partir de app.jsx. No editar.
function _extends() { _extends = Object.assign ? Object.assign.bind() : function (target) { for (var i = 1; i < arguments.length; i++) { var source = arguments[i]; for (var key in source) { if (Object.prototype.hasOwnProperty.call(source, key)) { target[key] = source[key]; } } } return target; }; return _extends.apply(this, arguments); }
(() => {
  const {
      useState,
      useEffect,
      useCallback,
      useRef
    } = React,
    C = window.Argos2;
  async function request(url, body) {
    let r;
    try {
      r = await fetch(url, body ? {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(body)
      } : undefined);
    } catch {
      throw new Error('Sin conexión con el servidor');
    }
    const j = await r.json().catch(() => null);
    if (r.status === 401 && !url.includes('session')) window.dispatchEvent(new Event('argos2-unauth'));
    if (!r.ok || !j) throw new Error(j && j.error || `El servidor no ha respondido bien (${r.status})`);
    return j;
  }
  const get = (action, p) => request('/api/argos-v2?' + new URLSearchParams({
    action,
    ...p
  }));
  const post = (action, b) => request('/api/argos-v2', {
    action,
    ...b
  });
  const when = d => d ? new Date(d).toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  }) : '';
  const ago = d => new Date(d).toLocaleString('es-ES', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  });
  const num = n => Number(n || 0).toLocaleString('es-ES');
  function download(name, data) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], {
      type: 'application/json'
    }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  const PATHS = {
    home: 'M3 3h6v7H3zM11 3h6v4h-6zM11 9h6v8h-6zM3 12h6v5H3z',
    opp: 'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM10 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
    crm: 'M3 3h4v14H3zM8.5 3h4v9h-4zM14 3h3v12h-3z',
    task: 'M4 10l4 4 8-9',
    gear: 'M3 6h14M3 14h14M7 4v4M13 12v4',
    plus: 'M10 4v12M4 10h12',
    menu: 'M3 5h14M3 10h14M3 15h14'
  };
  const Icon = ({
    n
  }) => React.createElement("svg", {
    width: "18",
    height: "18",
    viewBox: "0 0 20 20",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: "1.6",
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": "true"
  }, React.createElement("path", {
    d: PATHS[n]
  }));
  const Mark = () => React.createElement("svg", {
    width: "36",
    height: "36",
    viewBox: "0 0 36 36",
    fill: "none",
    stroke: "#58c3b9",
    strokeWidth: "2",
    "aria-hidden": "true"
  }, React.createElement("circle", {
    cx: "18",
    cy: "18",
    r: "16"
  }), React.createElement("circle", {
    cx: "18",
    cy: "18",
    r: "9"
  }), React.createElement("circle", {
    cx: "18",
    cy: "18",
    r: "2.5",
    fill: "#58c3b9"
  }));
  function Btn({
    k,
    onClick,
    children,
    ...p
  }) {
    const [busy, setBusy] = useState(false),
      alive = useRef(true);
    useEffect(() => {
      alive.current = true;
      return () => {
        alive.current = false;
      };
    }, []);
    const go = async e => {
      if (busy || !onClick) return;
      setBusy(true);
      try {
        await onClick(e);
      } finally {
        if (alive.current) setBusy(false);
      }
    };
    return React.createElement("button", _extends({
      type: "button",
      className: 'btn ' + (k || '')
    }, p, {
      disabled: p.disabled || busy,
      onClick: go
    }), busy && React.createElement("span", {
      className: "spin"
    }), children);
  }
  const Empty = ({
    t,
    children
  }) => React.createElement("div", {
    className: "empty"
  }, React.createElement("b", null, t), children);
  const Dot = ({
    c
  }) => React.createElement("i", {
    className: "dot",
    style: {
      background: c
    }
  });
  const Head = ({
    t,
    d,
    ctx,
    children
  }) => React.createElement("div", {
    className: "head"
  }, React.createElement("div", null, ctx && React.createElement("div", {
    className: "ctx"
  }, React.createElement(Dot, {
    c: ctx.color
  }), ctx.name), React.createElement("h1", null, t), d && React.createElement("p", null, d)), React.createElement("div", {
    className: "row wrap"
  }, children));
  const STATUS = {
    borrador: ['Borrador', 'warn'],
    activo: ['Activo', 'ok'],
    pausado: ['En pausa', ''],
    archivado: ['Archivado', '']
  };
  const Status = ({
    s
  }) => React.createElement("span", {
    className: 'pill ' + STATUS[s][1]
  }, STATUS[s][0]);
  const Score = ({
    o
  }) => o.score == null ? React.createElement("div", {
    className: "score"
  }, React.createElement("small", null, "Sin analizar")) : React.createElement("div", {
    className: "score"
  }, o.score, React.createElement("small", null, "Confianza ", o.confianza >= 70 ? 'alta' : o.confianza >= 40 ? 'media' : 'baja'));
  let fid = 0;
  function Field({
    label,
    hint,
    value,
    onChange,
    area,
    rows,
    children,
    ...p
  }) {
    const [id] = useState(() => 'f' + ++fid),
      a = {
        id,
        className: 'in',
        value: value == null ? '' : value,
        onChange: e => onChange(e.target.value),
        'aria-describedby': hint ? id + 'h' : undefined,
        ...p
      };
    return React.createElement("div", {
      className: "f"
    }, React.createElement("label", {
      htmlFor: id
    }, label), area ? React.createElement("textarea", _extends({
      rows: rows || 2
    }, a)) : p.options ? React.createElement("select", _extends({}, a, {
      options: undefined
    }), p.options.map(([v, l]) => React.createElement("option", {
      key: v,
      value: v
    }, l))) : React.createElement("input", a), hint && React.createElement("div", {
      className: "h",
      id: id + 'h'
    }, hint), children);
  }
  function Drawer({
    title,
    onClose,
    children
  }) {
    const ref = useRef(null),
      last = useRef(document.activeElement);
    useEffect(() => {
      ref.current.focus();
      const h = e => {
        if (e.key === 'Escape') onClose();
      };
      document.addEventListener('keydown', h);
      return () => {
        document.removeEventListener('keydown', h);
        last.current && last.current.focus && last.current.focus();
      };
    }, []);
    const trap = e => {
      if (e.key !== 'Tab') return;
      const f = [...ref.current.querySelectorAll('button,input,select,textarea,a')].filter(x => !x.disabled);
      if (!f.length) return;
      const [a, z] = [f[0], f[f.length - 1]];
      if (e.shiftKey && (document.activeElement === a || document.activeElement === ref.current)) {
        e.preventDefault();
        z.focus();
      } else if (!e.shiftKey && document.activeElement === z) {
        e.preventDefault();
        a.focus();
      }
    };
    return React.createElement("div", {
      className: "over",
      onMouseDown: e => e.target === e.currentTarget && onClose()
    }, React.createElement("section", {
      className: "drawer",
      role: "dialog",
      "aria-modal": "true",
      "aria-label": title,
      tabIndex: "-1",
      ref: ref,
      onKeyDown: trap
    }, React.createElement("div", {
      className: "row",
      style: {
        marginBottom: 16
      }
    }, React.createElement("h2", {
      className: "grow"
    }, title), React.createElement(Btn, {
      k: "q",
      onClick: onClose
    }, "Cerrar")), children));
  }
  function useLoad(fn, deps, ver) {
    const [s, set] = useState({}),
      n = useRef(0);
    const load = useCallback(async () => {
      const k = ++n.current;
      try {
        const data = await fn();
        if (k === n.current) set({
          data
        });
      } catch (e) {
        if (k === n.current) set(x => ({
          ...x,
          error: e.message
        }));
      }
    }, deps);
    useEffect(() => {
      set({});
      load();
    }, [load]);
    const first = useRef(true);
    useEffect(() => {
      if (first.current) first.current = false;else load();
    }, [ver]);
    return [s.data, s.error, load];
  }
  const Loading = ({
    error,
    retry
  }) => error ? React.createElement("div", {
    className: "note bad"
  }, error, " ", React.createElement(Btn, {
    k: "q",
    onClick: retry
  }, "Reintentar")) : React.createElement("div", {
    className: "empty"
  }, React.createElement("span", {
    className: "spin",
    style: {
      display: 'inline-block'
    }
  }), " Cargando\u2026");
  function Login({
    status,
    reload
  }) {
    const [email, setEmail] = useState(''),
      [password, setPw] = useState(''),
      [err, setErr] = useState(''),
      [busy, setBusy] = useState(false);
    const submit = async e => {
      e.preventDefault();
      if (busy) return;
      setErr('');
      setBusy(true);
      try {
        await request('/api/telos-session', {
          email,
          password
        });
        await reload();
      } catch (x) {
        setErr(x.message);
      }
      setBusy(false);
    };
    const out = async () => {
      await fetch('/api/telos-session', {
        method: 'DELETE'
      });
      await reload();
    };
    return React.createElement("div", {
      className: "gate"
    }, React.createElement("div", {
      className: "card"
    }, React.createElement(Mark, null), React.createElement("h1", {
      style: {
        marginTop: 14
      }
    }, "Argos 2.0"), status.forbidden ? React.createElement(React.Fragment, null, React.createElement("p", {
      className: "muted"
    }, "Tu usuario del Advisor no tiene acceso a Argos 2.0."), React.createElement(Btn, {
      onClick: out
    }, "Entrar con otro usuario")) : React.createElement("form", {
      onSubmit: submit
    }, React.createElement("p", {
      className: "muted",
      style: {
        marginBottom: 20
      }
    }, "Espacio privado. Entra con tu usuario de DBCG Advisor."), React.createElement(Field, {
      label: "Email",
      type: "email",
      autoComplete: "username",
      required: true,
      value: email,
      onChange: setEmail
    }), React.createElement(Field, {
      label: "Contrase\xF1a",
      type: "password",
      autoComplete: "current-password",
      required: true,
      value: password,
      onChange: setPw
    }), err && React.createElement("div", {
      className: "note bad",
      role: "alert"
    }, err), React.createElement("button", {
      className: "btn p",
      style: {
        width: '100%'
      },
      disabled: busy
    }, busy && React.createElement("span", {
      className: "spin"
    }), "Entrar"))));
  }
  function Setup({
    status,
    reload,
    act
  }) {
    return React.createElement("div", {
      className: "gate"
    }, React.createElement("div", {
      className: "card"
    }, React.createElement(Mark, null), React.createElement("h1", {
      style: {
        marginTop: 14
      }
    }, "Preparar Argos 2.0"), !status.base ? React.createElement(React.Fragment, null, React.createElement("p", {
      className: "muted"
    }, "Has entrado bien. Falta la base de datos: este despliegue no encuentra ninguna conexi\xF3n a Neon."), React.createElement("ol", {
      className: "sm"
    }, React.createElement("li", null, "En Vercel, abre ", React.createElement("b", null, "Storage"), " y comprueba que existe una base Neon."), React.createElement("li", null, "\xC1brela y comprueba que est\xE1 conectada a este proyecto en el entorno ", React.createElement("b", null, status.entorno === 'production' ? 'Production' : 'Preview'), "."), React.createElement("li", null, "Si la conectaste hace poco, vuelve a desplegar: Deployments \u2192 \u22EF \u2192 Redeploy.")), React.createElement("div", {
      className: "item"
    }, React.createElement("div", {
      className: "grow"
    }, "Base de datos"), React.createElement("span", {
      className: "pill warn"
    }, "No encontrada")), React.createElement("div", {
      className: "item"
    }, React.createElement("div", {
      className: "grow"
    }, "Clave de OpenAI"), React.createElement("span", {
      className: 'pill ' + (status.ia ? 'ok' : 'warn')
    }, status.ia ? 'Configurada' : 'No encontrada')), React.createElement("div", {
      className: "item"
    }, React.createElement("div", {
      className: "grow"
    }, "Datos de Argos original"), React.createElement("span", {
      className: 'pill ' + (status.v1 ? 'ok' : 'warn')
    }, status.v1 ? 'Configurados' : 'No encontrados')), React.createElement("div", {
      className: "row mt2"
    }, React.createElement(Btn, {
      k: "p",
      onClick: reload
    }, "Comprobar de nuevo"), React.createElement("span", {
      className: "muted sm"
    }, "Entorno ", status.entorno, status.version && ' · versión ' + status.version))) : React.createElement(React.Fragment, null, React.createElement("p", {
      className: "muted",
      style: {
        marginBottom: 16
      }
    }, "La base de datos est\xE1 conectada y hay que crear sus tablas. Argos original no se ve afectado."), React.createElement(Btn, {
      k: "p",
      onClick: () => act(async () => {
        await post('db-migrate');
        await reload();
      })
    }, "Preparar base de datos"))));
  }
  const parse = () => {
    const [v, id] = location.hash.replace(/^#\/?/, '').split('/');
    return {
      v: v || 'inicio',
      id: id || ''
    };
  };
  function App() {
    const [status, setStatus] = useState(null),
      [err, setErr] = useState(''),
      [route, setRoute] = useState(parse),
      [home, setHome] = useState(null),
      [toast, setToast] = useState(null),
      [menu, setMenu] = useState(false),
      [pid, setPid] = useState(''),
      [ver, setVer] = useState(0),
      [ficha, setFicha] = useState(null);
    const timer = useRef(0);
    const say = useCallback((m, bad) => {
      clearTimeout(timer.current);
      setToast({
        m,
        bad
      });
      timer.current = setTimeout(() => setToast(null), bad ? 7000 : 3200);
    }, []);
    const act = useCallback(async (fn, ok) => {
      try {
        const r = await fn();
        if (ok) say(ok);
        return r === undefined ? true : r;
      } catch (e) {
        say(e.message, true);
        return null;
      }
    }, [say]);
    const reload = useCallback(async () => {
      try {
        const s = await get('status');
        setStatus(s);
        setErr('');
        if (s.authed && s.base && !s.pendientes.length) setHome(await get('home'));
      } catch (e) {
        setErr(e.message);
      }
    }, []);
    useEffect(() => {
      reload();
      const h = () => {
          setRoute(parse());
          setMenu(false);
          window.scrollTo(0, 0);
        },
        u = () => setStatus({
          authed: false
        });
      window.addEventListener('hashchange', h);
      window.addEventListener('argos2-unauth', u);
      return () => {
        window.removeEventListener('hashchange', h);
        window.removeEventListener('argos2-unauth', u);
      };
    }, [reload]);
    useEffect(() => {
      if (route.id && ['pipeline', 'configurar'].includes(route.v)) setPid(route.id);
    }, [route]);
    const running = !!(home && home.enCurso.length);
    useEffect(() => {
      if (!running) return;
      let stop = false,
        t,
        bad = 0;
      const step = async () => {
        try {
          const r = await post('engine-tick');
          bad = 0;
          if (r.cambios && !stop) {
            setVer(v => v + 1);
            await reload();
          }
        } catch (e) {
          if (++bad === 3 && !stop) say('La investigación no avanza: ' + e.message, true);
        }
        if (!stop) t = setTimeout(step, bad ? 20000 : 5000);
      };
      step();
      return () => {
        stop = true;
        clearTimeout(t);
      };
    }, [running, reload, say]);
    const go = to => {
      location.hash = '#/' + to;
    };
    if (!status || status.authed && status.base && !status.pendientes.length && !home) return React.createElement("div", {
      className: "gate"
    }, err ? React.createElement(Loading, {
      error: err,
      retry: reload
    }) : React.createElement(Loading, null));
    if (!status.authed) return React.createElement(Login, {
      status: status,
      reload: reload
    });
    if (!status.base || status.pendientes.length) return React.createElement(React.Fragment, null, React.createElement(Setup, {
      status: status,
      reload: reload,
      act: act
    }), toast && React.createElement("div", {
      className: "toast bad",
      role: "alert"
    }, toast.m));
    const live = home.pipelines.filter(p => p.status !== 'archivado'),
      cur = live.find(p => p.id === pid) || live[0] || null;
    const bump = async () => {
        setVer(v => v + 1);
        await reload();
      },
      ctx = {
        status,
        home,
        live,
        cur,
        setPid,
        reload,
        act,
        say,
        go,
        ver,
        bump,
        open: (p, id) => setFicha({
          p,
          id
        })
      };
    const N = ({
      v,
      i,
      l,
      n
    }) => React.createElement("button", {
      className: 'nav' + (route.v === v ? ' on' : ''),
      "aria-current": route.v === v ? 'page' : undefined,
      onClick: () => go(v)
    }, React.createElement(Icon, {
      n: i
    }), l, n ? React.createElement("span", {
      className: "n"
    }, n) : null);
    const View = {
      inicio: Command,
      oportunidades: Opportunities,
      crm: Crm,
      acciones: Actions,
      motor: Governance
    }[route.v];
    return React.createElement("div", {
      className: "shell"
    }, React.createElement("div", {
      className: "bar"
    }, React.createElement(Btn, {
      onClick: () => setMenu(!menu),
      "aria-expanded": menu,
      "aria-label": "Men\xFA"
    }, React.createElement(Icon, {
      n: "menu"
    })), React.createElement("b", null, "Argos"), cur && React.createElement("span", {
      className: "row sm grow"
    }, React.createElement(Dot, {
      c: cur.color
    }), cur.name)), React.createElement("aside", {
      className: 'side' + (menu ? ' open' : '')
    }, React.createElement("div", {
      className: "brand"
    }, React.createElement(Mark, null), React.createElement("div", null, React.createElement("b", null, "ARGOS"), React.createElement("small", null, "Inteligencia comercial"))), React.createElement("nav", {
      "aria-label": "Principal"
    }, React.createElement(N, {
      v: "inicio",
      i: "home",
      l: "Command Center"
    }), React.createElement(N, {
      v: "oportunidades",
      i: "opp",
      l: "Oportunidades"
    }), React.createElement(N, {
      v: "crm",
      i: "crm",
      l: "CRM relacional"
    }), React.createElement(N, {
      v: "acciones",
      i: "task",
      l: "Acciones pendientes",
      n: home.acciones.length + home.tareas.length
    }), React.createElement("div", {
      className: "nl"
    }, "Mis pipelines"), live.map(p => React.createElement("button", {
      key: p.id,
      className: 'nav' + (['pipeline', 'configurar'].includes(route.v) && route.id === p.id ? ' on' : ''),
      onClick: () => go('pipeline/' + p.id)
    }, React.createElement(Dot, {
      c: p.color
    }), p.name)), React.createElement("button", {
      className: 'nav' + (route.v === 'nuevo' ? ' on' : ''),
      onClick: () => go('nuevo')
    }, React.createElement(Icon, {
      n: "plus"
    }), "Crear pipeline"), React.createElement("div", {
      className: "nl"
    }, "Configuraci\xF3n"), React.createElement(N, {
      v: "motor",
      i: "gear",
      l: "Motor y gobernanza"
    })), React.createElement("div", {
      className: "foot"
    }, status.email, React.createElement("br", null), React.createElement("button", {
      onClick: async () => {
        await fetch('/api/telos-session', {
          method: 'DELETE'
        });
        reload();
      }
    }, "Cerrar sesi\xF3n"))), React.createElement("main", {
      className: "main"
    }, React.createElement("div", {
      className: "page"
    }, View ? React.createElement(View, {
      ctx: ctx
    }) : route.v === 'nuevo' ? React.createElement(NewPipeline, {
      ctx: ctx
    }) : route.v === 'pipeline' ? React.createElement(Pipeline, {
      key: route.id,
      ctx: ctx,
      id: route.id
    }) : route.v === 'configurar' ? React.createElement(Wizard, {
      key: route.id,
      ctx: ctx,
      id: route.id
    }) : React.createElement(Empty, {
      t: "Esta p\xE1gina no existe"
    }, React.createElement(Btn, {
      onClick: () => go('inicio')
    }, "Ir al Command Center")))), ficha && React.createElement(Ficha, {
      key: ficha.id,
      ctx: ctx,
      pid: ficha.p,
      id: ficha.id,
      onClose: () => setFicha(null)
    }), toast && React.createElement("div", {
      className: 'toast' + (toast.bad ? ' bad' : ''),
      role: toast.bad ? 'alert' : 'status'
    }, toast.m));
  }
  const pipeOf = (ctx, id) => ctx.home.pipelines.find(p => p.id === id) || {
    name: '',
    color: '#888'
  };
  const Name = ({
    ctx,
    o,
    children
  }) => React.createElement("button", {
    type: "button",
    className: "link",
    onClick: () => ctx.open(o.pipelineId, o.id)
  }, children || o.nombre);
  const ActionRow = ({
    ctx,
    o
  }) => React.createElement("div", {
    className: "item stack"
  }, React.createElement(Dot, {
    c: pipeOf(ctx, o.pipelineId).color
  }), React.createElement("div", {
    className: "grow"
  }, React.createElement(Name, {
    ctx: ctx,
    o: o
  }, o.siguiente.accion), React.createElement("span", {
    className: "muted"
  }, o.nombre, " \xB7 ", pipeOf(ctx, o.pipelineId).name, " \xB7 ", o.siguiente.motivo)), o.siguiente.urgencia === 3 && React.createElement("span", {
    className: "pill warn"
  }, "Hoy"));
  const TaskRow = ({
    ctx,
    t
  }) => React.createElement("div", {
    className: "item"
  }, React.createElement(Dot, {
    c: pipeOf(ctx, t.pipeline_id).color
  }), React.createElement("div", {
    className: "grow"
  }, React.createElement("b", null, t.title), React.createElement("span", {
    className: "muted"
  }, pipeOf(ctx, t.pipeline_id).name, t.due_on ? ' · ' + when(t.due_on + 'T12:00:00') : '')));
  function Command({
    ctx
  }) {
    const {
        home,
        live,
        go
      } = ctx,
      sum = k => live.reduce((a, p) => a + p.counts[k], 0);
    if (!live.length) return React.createElement(React.Fragment, null, React.createElement(Head, {
      t: "Command Center",
      d: "Aqu\xED ver\xE1s cada d\xEDa qu\xE9 oportunidades merecen tu tiempo y a qui\xE9n contactar."
    }), React.createElement("div", {
      className: "card"
    }, React.createElement(Empty, {
      t: "Empieza por tu primera iniciativa comercial"
    }, "Cu\xE9ntale a Argos qu\xE9 ofreces y a qui\xE9n. Tardar\xE1s menos de diez minutos.", React.createElement("div", {
      className: "row wrap",
      style: {
        justifyContent: 'center'
      }
    }, React.createElement(Btn, {
      k: "p",
      onClick: () => go('nuevo')
    }, "Crear pipeline"), React.createElement(ImportConfig, {
      ctx: ctx
    })))));
    const top = home.prioritarias;
    return React.createElement(React.Fragment, null, React.createElement(Head, {
      t: "Command Center",
      d: new Date().toLocaleDateString('es-ES', {
        weekday: 'long',
        day: 'numeric',
        month: 'long'
      }).replace(/^./, x => x.toUpperCase())
    }), home.enCurso.length > 0 && React.createElement("div", {
      className: "note row wrap"
    }, React.createElement("span", {
      className: "spin"
    }), React.createElement("span", {
      className: "grow"
    }, "Investigando en ", home.enCurso.map(r => pipeOf(ctx, r.pipeline_id).name).join(', '), "."), React.createElement(Btn, {
      k: "q",
      onClick: () => go('pipeline/' + home.enCurso[0].pipeline_id)
    }, "Ver progreso")), React.createElement("div", {
      className: "grid g2"
    }, React.createElement("section", {
      className: "card"
    }, React.createElement("h2", null, "Qu\xE9 hacer hoy"), React.createElement("div", {
      className: "mt"
    }, home.tareas.map(t => React.createElement(TaskRow, {
      key: t.id,
      ctx: ctx,
      t: t
    })), home.acciones.slice(0, 5).map(o => React.createElement(ActionRow, {
      key: o.id,
      ctx: ctx,
      o: o
    })), !home.acciones.length && !home.tareas.length && React.createElement(Empty, {
      t: "Nada pendiente"
    }, live.some(p => p.status === 'borrador') ? 'Hay pipelines por configurar.' : 'Tus relaciones están al día.'), home.acciones.length > 5 && React.createElement(Btn, {
      k: "q",
      onClick: () => go('acciones')
    }, "Ver las ", home.acciones.length, " acciones"))), React.createElement("section", {
      className: "card"
    }, React.createElement("h2", null, "Oportunidades prioritarias"), React.createElement("div", {
      className: "mt"
    }, top.map(o => React.createElement("div", {
      className: "item",
      key: o.id
    }, React.createElement(Dot, {
      c: pipeOf(ctx, o.pipelineId).color
    }), React.createElement("div", {
      className: "grow"
    }, React.createElement(Name, {
      ctx: ctx,
      o: o
    }), React.createElement("span", {
      className: "muted"
    }, o.porQueAhora || 'Sin motivo registrado', o.contacto ? ` · ${o.contacto.nombre}, ${o.contacto.cargo}` : '')), React.createElement(Score, {
      o: o
    }))), !top.length && React.createElement(Empty, {
      t: "Todav\xEDa no hay prioridades"
    }, live.some(p => p.status === 'activo') ? 'Inicia una investigación desde uno de tus pipelines.' : 'Aprueba la misión de un pipeline para empezar a investigar.')))), React.createElement("div", {
      className: "stats mt2"
    }, [['Pipelines activos', live.filter(p => p.status === 'activo').length], ['Nuevas esta semana', sum('nuevas')], ['Por cualificar', sum('por_cualificar')], ['Prioritarias', sum('prioritarias')], ['Relaciones activas', sum('relaciones')], ['Reuniones', sum('reuniones')]].map(([l, n]) => React.createElement("div", {
      key: l
    }, React.createElement("b", null, num(n)), React.createElement("span", null, l)))), React.createElement("div", {
      className: "sec"
    }, React.createElement("h2", null, "Mis pipelines"), React.createElement(Btn, {
      onClick: () => go('nuevo')
    }, "Crear pipeline")), React.createElement("div", {
      className: "grid g3"
    }, live.map(p => React.createElement("button", {
      key: p.id,
      className: "card pipe",
      onClick: () => go('pipeline/' + p.id)
    }, React.createElement("span", {
      className: "row"
    }, React.createElement(Dot, {
      c: p.color
    }), React.createElement("b", {
      className: "grow"
    }, p.name), React.createElement(Status, {
      s: p.status
    })), React.createElement("span", {
      className: "muted sm"
    }, p.description || (p.mission_version ? 'Misión v' + p.mission_version : 'Misión pendiente de aprobar')), React.createElement("span", {
      className: "stat3"
    }, React.createElement("span", null, React.createElement("b", null, num(p.counts.nuevas)), "Nuevas"), React.createElement("span", null, React.createElement("b", null, num(p.counts.prioritarias)), "Prioritarias"), React.createElement("span", null, React.createElement("b", null, num(p.counts.relaciones)), "En relaci\xF3n"))))), React.createElement("div", {
      className: "grid g21 mt2"
    }, React.createElement("section", {
      className: "card"
    }, React.createElement("h2", null, "Weekly Intelligence Brief"), React.createElement("div", {
      className: "mt"
    }, live.filter(p => p.status === 'activo').map(p => React.createElement("div", {
      className: "item",
      key: p.id,
      style: {
        alignItems: 'flex-start'
      }
    }, React.createElement("span", {
      style: {
        paddingTop: 5
      }
    }, React.createElement(Dot, {
      c: p.color
    })), React.createElement("div", {
      className: "grow"
    }, React.createElement("b", null, p.name), p.brief.destacadas.length ? p.brief.destacadas.map(o => React.createElement("div", {
      key: o.id,
      className: "sm"
    }, React.createElement(Name, {
      ctx: ctx,
      o: {
        ...o,
        pipelineId: p.id
      }
    }), " \u2014 ", o.porQueAhora || 'sin motivo registrado')) : React.createElement("span", {
      className: "muted"
    }, "Sin oportunidades suficientemente investigadas esta semana.", p.brief.seguimientos ? ` ${p.brief.seguimientos} ${p.brief.seguimientos === 1 ? 'relación requiere' : 'relaciones requieren'} seguimiento.` : '')))), !live.some(p => p.status === 'activo') && React.createElement(Empty, {
      t: "Sin pipelines activos"
    }, "Aprueba una misi\xF3n para recibir su resumen semanal."))), React.createElement("section", {
      className: "card"
    }, React.createElement("h2", null, "Actividad reciente"), React.createElement("div", {
      className: "mt"
    }, React.createElement(Activity, {
      ctx: ctx,
      list: home.actividad.slice(0, 6)
    })))));
  }
  const Activity = ({
    ctx,
    list
  }) => list.length ? list.map(a => React.createElement("div", {
    className: "item",
    key: a.id
  }, React.createElement("div", {
    className: "grow"
  }, a.summary, React.createElement("br", null), React.createElement("span", {
    className: "muted"
  }, ago(a.at), a.pipeline_id && pipeOf(ctx, a.pipeline_id).name ? ' · ' + pipeOf(ctx, a.pipeline_id).name : '')))) : React.createElement(Empty, {
    t: "Sin actividad todav\xEDa"
  });
  const Picker = ({
    ctx
  }) => React.createElement("select", {
    className: "in",
    style: {
      width: 'auto',
      maxWidth: '100%'
    },
    "aria-label": "Pipeline",
    value: ctx.cur.id,
    onChange: e => ctx.setPid(e.target.value)
  }, ctx.live.map(p => React.createElement("option", {
    key: p.id,
    value: p.id
  }, p.name)));
  const NoPipe = ({
    ctx
  }) => React.createElement("div", {
    className: "card"
  }, React.createElement(Empty, {
    t: "A\xFAn no tienes pipelines"
  }, React.createElement(Btn, {
    k: "p",
    onClick: () => ctx.go('nuevo')
  }, "Crear pipeline")));
  const stageLabel = (p, id) => (p.stages.find(s => s.id === id) || {
    label: id
  }).label;
  function Opportunities({
    ctx
  }) {
    const [tab, setTab] = useState('o');
    if (!ctx.cur) return React.createElement(NoPipe, {
      ctx: ctx
    });
    return React.createElement(React.Fragment, null, React.createElement(Head, {
      t: "Oportunidades",
      ctx: ctx.cur,
      d: "Cada pipeline tiene su propia base. Nada se comparte entre ellos."
    }, React.createElement(Picker, {
      ctx: ctx
    })), React.createElement("div", {
      className: "row",
      style: {
        marginBottom: 14
      }
    }, React.createElement(Btn, {
      k: tab === 'o' ? 'p' : '',
      "aria-pressed": tab === 'o',
      onClick: () => setTab('o')
    }, "Oportunidades"), React.createElement(Btn, {
      k: tab === 'c' ? 'p' : '',
      "aria-pressed": tab === 'c',
      onClick: () => setTab('c')
    }, "Base de cuentas")), tab === 'o' ? React.createElement(OppTable, {
      key: ctx.cur.id,
      ctx: ctx
    }) : React.createElement(Accounts, {
      key: ctx.cur.id,
      ctx: ctx
    }));
  }
  const PRIO = {
    prioritaria: ['Prioritaria', 'ok'],
    interesante: ['Interesante', ''],
    baja: ['Baja', ''],
    no_elegible: ['No cumple requisitos', 'bad'],
    sin_analizar: ['Sin analizar', '']
  };
  function OppTable({
    ctx
  }) {
    const p = ctx.cur,
      [closed, setClosed] = useState(false),
      [d, err, load] = useLoad(() => get('opportunities', {
        id: p.id,
        ...(closed ? {
          closed: 1
        } : {})
      }), [p.id, closed], ctx.ver);
    const list = d ? [...d.oportunidades].sort((a, b) => (a.etapa === 'descubierta') - (b.etapa === 'descubierta')) : [];
    return React.createElement(React.Fragment, null, React.createElement("label", {
      className: "row sm",
      style: {
        marginBottom: 12
      }
    }, React.createElement("input", {
      type: "checkbox",
      checked: closed,
      onChange: e => setClosed(e.target.checked)
    }), "Ver cerradas y descartadas"), !d ? React.createElement(Loading, {
      error: err,
      retry: load
    }) : !list.length ? React.createElement("div", {
      className: "card"
    }, React.createElement(Empty, {
      t: closed ? 'Nada cerrado ni descartado' : 'Sin oportunidades todavía'
    }, !closed && React.createElement(React.Fragment, null, React.createElement("span", null, "Inicia una investigaci\xF3n desde la p\xE1gina del pipeline."), React.createElement("br", null), React.createElement(Btn, {
      onClick: () => ctx.go('pipeline/' + p.id)
    }, "Ir al pipeline")))) : React.createElement("div", {
      className: "card tw"
    }, React.createElement("table", null, React.createElement("thead", null, React.createElement("tr", null, React.createElement("th", null, "Organizaci\xF3n"), React.createElement("th", null, closed ? 'Motivo' : 'Por qué ahora'), React.createElement("th", null, "Etapa"), React.createElement("th", {
      style: {
        textAlign: 'right'
      }
    }, "Score"))), React.createElement("tbody", null, list.map(o => React.createElement("tr", {
      key: o.id
    }, React.createElement("td", null, React.createElement(Name, {
      ctx: ctx,
      o: o
    }), React.createElement("div", {
      className: "muted sm"
    }, [o.sector, o.lugar].filter(Boolean).join(' · ')), o.origen === 'argos_v1' && React.createElement("span", {
      className: "pill"
    }, "Heredada de Argos original")), React.createElement("td", null, closed ? o.motivoCierre || React.createElement("span", {
      className: "muted"
    }, "Sin motivo registrado") : o.porQueAhora || (o.senalInicial ? React.createElement("span", {
      className: "muted"
    }, "Se\xF1al inicial, sin contrastar: ", o.senalInicial) : o.hipotesis || React.createElement("span", {
      className: "muted"
    }, "Pendiente de investigar"))), React.createElement("td", null, React.createElement("span", {
      className: "pill"
    }, stageLabel(p, o.etapa))), React.createElement("td", null, React.createElement(Score, {
      o: o
    }), !closed && o.prioridad === 'prioritaria' && React.createElement("div", {
      style: {
        textAlign: 'right'
      }
    }, React.createElement("span", {
      className: "pill ok"
    }, "Prioritaria")))))))));
  }
  function Accounts({
    ctx
  }) {
    const [q, setQ] = useState(''),
      [search, setSearch] = useState(''),
      [offset, setOff] = useState(0);
    useEffect(() => {
      const t = setTimeout(() => {
        setSearch(q);
        setOff(0);
      }, 300);
      return () => clearTimeout(t);
    }, [q]);
    const [d, err, load] = useLoad(() => get('accounts', {
      id: ctx.cur.id,
      search,
      offset
    }), [ctx.cur.id, search, offset], ctx.ver);
    return React.createElement(React.Fragment, null, React.createElement("div", {
      style: {
        marginBottom: 14,
        maxWidth: 360
      }
    }, React.createElement("input", {
      className: "in",
      type: "search",
      "aria-label": "Buscar organizaci\xF3n",
      placeholder: "Buscar organizaci\xF3n",
      value: q,
      onChange: e => setQ(e.target.value)
    })), !d ? React.createElement(Loading, {
      error: err,
      retry: load
    }) : !d.cuentas.length ? React.createElement("div", {
      className: "card"
    }, React.createElement(Empty, {
      t: search ? 'Ninguna organización coincide' : 'Base vacía'
    }, !search && 'Puedes traer las empresas de Argos original desde la página del pipeline.')) : React.createElement("div", {
      className: "card tw"
    }, React.createElement("table", null, React.createElement("thead", null, React.createElement("tr", null, React.createElement("th", null, "Organizaci\xF3n"), React.createElement("th", null, "Actividad"), React.createElement("th", {
      style: {
        textAlign: 'right'
      }
    }, "Empleados"), React.createElement("th", {
      style: {
        textAlign: 'right'
      }
    }, "Ventas"), React.createElement("th", null, "Investigada"), React.createElement("th", null))), React.createElement("tbody", null, d.cuentas.map(a => React.createElement("tr", {
      key: a.id
    }, React.createElement("td", null, React.createElement("b", null, a.name), React.createElement("div", {
      className: "muted sm"
    }, a.location), C.safeUrl(a.website) && React.createElement("a", {
      className: "sm",
      href: C.safeUrl(a.website),
      target: "_blank",
      rel: "noopener noreferrer"
    }, C.domainOf(a.website)), " ", a.dismissed && React.createElement("span", {
      className: "pill"
    }, "Descartada")), React.createElement("td", {
      className: "sm"
    }, a.sector), React.createElement("td", {
      style: {
        textAlign: 'right'
      }
    }, a.employees == null ? '—' : num(a.employees)), React.createElement("td", {
      style: {
        textAlign: 'right'
      }
    }, a.revenue_eur == null ? '—' : (a.revenue_eur / 1e6).toLocaleString('es-ES', {
      maximumFractionDigits: 1
    }) + ' M€'), React.createElement("td", {
      className: "sm"
    }, a.researched_at ? when(a.researched_at) : '—'), React.createElement("td", null, React.createElement(Btn, {
      k: "q",
      "aria-label": 'Investigar ' + a.name,
      disabled: ctx.cur.status !== 'activo' || !ctx.status.ia,
      onClick: () => investigate(ctx, ctx.cur.id, a.id, 'research')
    }, "Investigar")))))), React.createElement("div", {
      className: "row mt"
    }, React.createElement("span", {
      className: "muted sm grow"
    }, offset + 1, "\u2013", offset + d.cuentas.length, " de ", num(d.total)), React.createElement(Btn, {
      disabled: !offset,
      onClick: () => setOff(Math.max(0, offset - 50))
    }, "Anterior"), React.createElement(Btn, {
      disabled: offset + 50 >= d.total,
      onClick: () => setOff(offset + 50)
    }, "Siguiente"))));
  }
  const moveTo = (ctx, pipelineId, o, stage) => {
    if (stage === o.etapa) return;
    let motivo;
    if (['perdida', 'descartada'].includes(stage)) {
      motivo = window.prompt(`¿Por qué se ${stage === 'perdida' ? 'ha perdido' : 'descarta'} «${o.nombre}»?`);
      if (!motivo || !motivo.trim()) return;
    }
    return ctx.act(async () => {
      await post('stage-move', {
        pipelineId,
        id: o.id,
        stage,
        from: o.etapa,
        motivo
      });
      await ctx.bump();
    }, 'Ahora en «' + stageLabel(pipeOf(ctx, pipelineId), stage) + '»');
  };
  const StagePick = ({
    ctx,
    p,
    o,
    label
  }) => React.createElement("select", {
    className: "in stage",
    "aria-label": (label || 'Etapa de ') + o.nombre,
    value: o.etapa,
    onChange: e => moveTo(ctx, p.id, o, e.target.value)
  }, p.stages.filter(s => s.visible || s.id === o.etapa).map(s => React.createElement("option", {
    key: s.id,
    value: s.id
  }, s.label)));
  function Crm({
    ctx
  }) {
    const [tab, setTab] = useState('k'),
      [q, setQ] = useState(''),
      [closed, setClosed] = useState(false),
      [add, setAdd] = useState(false);
    if (!ctx.cur) return React.createElement(NoPipe, {
      ctx: ctx
    });
    return React.createElement(React.Fragment, null, React.createElement(Head, {
      t: "CRM relacional",
      ctx: ctx.cur,
      d: "Arrastra las tarjetas o usa el selector para cambiar de etapa."
    }, React.createElement(Picker, {
      ctx: ctx
    }), React.createElement(Btn, {
      k: "p",
      onClick: () => setAdd(true)
    }, "A\xF1adir organizaci\xF3n")), React.createElement("div", {
      className: "row wrap",
      style: {
        marginBottom: 14
      }
    }, React.createElement(Btn, {
      k: tab === 'k' ? 'p' : '',
      "aria-pressed": tab === 'k',
      onClick: () => setTab('k')
    }, "Tablero"), React.createElement(Btn, {
      k: tab === 't' ? 'p' : '',
      "aria-pressed": tab === 't',
      onClick: () => setTab('t')
    }, "Tabla"), React.createElement("input", {
      className: "in",
      type: "search",
      style: {
        width: 230
      },
      "aria-label": "Buscar en el CRM",
      placeholder: "Organizaci\xF3n o persona",
      value: q,
      onChange: e => setQ(e.target.value)
    }), React.createElement("label", {
      className: "row sm"
    }, React.createElement("input", {
      type: "checkbox",
      checked: closed,
      onChange: e => setClosed(e.target.checked)
    }), "Ver cerradas")), React.createElement(Board, {
      key: ctx.cur.id,
      ctx: ctx,
      table: tab === 't',
      q: C.normName(q),
      closed: closed
    }), add && React.createElement(NewOpp, {
      ctx: ctx,
      onClose: () => setAdd(false)
    }));
  }
  function NewOpp({
    ctx,
    onClose
  }) {
    const [f, set] = useState({
        name: '',
        web: '',
        sector: '',
        location: ''
      }),
      F = (k, label, x) => React.createElement(Field, _extends({
        label: label,
        value: f[k],
        onChange: v => set({
          ...f,
          [k]: v
        })
      }, x));
    const save = async () => {
      const r = await ctx.act(async () => {
        const x = await post('opportunity-create', {
          pipelineId: ctx.cur.id,
          ...f
        });
        await ctx.bump();
        return x;
      });
      if (r) {
        if (r.existente) ctx.say('Ya estaba en este pipeline: te la abro');
        onClose();
        ctx.open(ctx.cur.id, r.id);
      }
    };
    return React.createElement(Drawer, {
      title: "A\xF1adir organizaci\xF3n",
      onClose: onClose
    }, React.createElement("p", {
      className: "muted sm",
      style: {
        marginBottom: 14
      }
    }, "Se guarda solo en ", ctx.cur.name, "."), F('name', 'Organización', {
      maxLength: 200,
      autoFocus: true
    }), F('web', 'Web (opcional)', {
      placeholder: 'empresa.com'
    }), F('sector', 'Actividad (opcional)'), F('location', 'Ubicación (opcional)'), React.createElement(Btn, {
      k: "p",
      disabled: !f.name.trim(),
      onClick: save
    }, "A\xF1adir"));
  }
  function Board({
    ctx,
    table,
    q,
    closed
  }) {
    const p = ctx.cur,
      [d, err, load] = useLoad(async () => {
        const [a, b] = await Promise.all([get('opportunities', {
          id: p.id
        }), closed ? get('opportunities', {
          id: p.id,
          closed: 1
        }) : null]);
        return a.oportunidades.concat(b ? b.oportunidades : []);
      }, [p.id, closed], ctx.ver),
      [over, setOver] = useState('');
    if (!d) return React.createElement(Loading, {
      error: err,
      retry: load
    });
    const list = q ? d.filter(o => C.normName([o.nombre, ...o.stakeholders.map(s => s.nombre)].join(' ')).includes(q)) : d,
      who = o => o.stakeholders.find(s => s.verificado) || o.stakeholders[0];
    if (!d.length) return React.createElement("div", {
      className: "card"
    }, React.createElement(Empty, {
      t: "Sin relaciones todav\xEDa"
    }, "Busca oportunidades desde el pipeline o a\xF1ade una organizaci\xF3n."));
    if (!list.length) return React.createElement("div", {
      className: "card"
    }, React.createElement(Empty, {
      t: "Nada coincide con la b\xFAsqueda"
    }));
    if (table) return React.createElement("div", {
      className: "card tw"
    }, React.createElement("table", null, React.createElement("thead", null, React.createElement("tr", null, React.createElement("th", null, "Organizaci\xF3n"), React.createElement("th", null, "Etapa"), React.createElement("th", null, "Siguiente acci\xF3n"), React.createElement("th", null, "\xDAltimo contacto"), React.createElement("th", {
      style: {
        textAlign: 'right'
      }
    }, "Score"))), React.createElement("tbody", null, list.map(o => React.createElement("tr", {
      key: o.id
    }, React.createElement("td", null, React.createElement(Name, {
      ctx: ctx,
      o: o
    }), React.createElement("div", {
      className: "muted sm"
    }, who(o) ? [who(o).nombre, who(o).cargo].filter(Boolean).join(', ') : 'Sin persona localizada')), React.createElement("td", null, React.createElement(StagePick, {
      ctx: ctx,
      p: p,
      o: o
    })), React.createElement("td", null, o.siguiente ? o.siguiente.accion : o.seguimiento ? React.createElement("span", {
      className: "muted"
    }, "Seguimiento el ", when(o.seguimiento + 'T12:00:00')) : React.createElement("span", {
      className: "muted"
    }, o.motivoCierre || '—')), React.createElement("td", {
      className: "sm"
    }, when(o.ultimaInteraccion) || '—'), React.createElement("td", null, React.createElement(Score, {
      o: o
    })))))));
    const cols = p.stages.filter(s => C.CLOSED.includes(s.id) ? closed : s.visible || list.some(o => o.etapa === s.id));
    const drop = (e, s) => {
      e.preventDefault();
      setOver('');
      const o = d.find(x => x.id === e.dataTransfer.getData('text/plain'));
      if (o) moveTo(ctx, p.id, o, s.id);
    };
    return React.createElement("div", {
      className: "board",
      tabIndex: "0",
      role: "region",
      "aria-label": "Tablero de relaciones"
    }, cols.map(s => {
      const l = list.filter(o => o.etapa === s.id);
      return React.createElement("div", {
        className: 'col' + (over === s.id ? ' over-col' : ''),
        key: s.id,
        "data-stage": s.id,
        onDragOver: e => {
          e.preventDefault();
          if (over !== s.id) setOver(s.id);
        },
        onDrop: e => drop(e, s)
      }, React.createElement("h3", null, s.label, React.createElement("span", {
        className: "muted"
      }, l.length)), l.slice(0, 60).map(o => React.createElement("div", {
        className: "deal",
        key: o.id,
        draggable: true,
        onDragStart: e => {
          e.dataTransfer.setData('text/plain', o.id);
          e.dataTransfer.effectAllowed = 'move';
        },
        onDragEnd: () => setOver('')
      }, React.createElement(Name, {
        ctx: ctx,
        o: o
      }), React.createElement("div", {
        className: "muted sm"
      }, (who(o) || {}).nombre || o.sector), o.siguiente && React.createElement("div", {
        className: "sm mt"
      }, o.siguiente.accion), React.createElement(StagePick, {
        ctx: ctx,
        p: p,
        o: o,
        label: "Mover "
      }))), l.length > 60 && React.createElement("p", {
        className: "sm muted"
      }, "Y ", l.length - 60, " m\xE1s. Usa la tabla o el buscador."));
    }));
  }
  const localDay = (n = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  };
  function TaskForm({
    ctx,
    pid,
    opp
  }) {
    const [t, setT] = useState(''),
      [d, setD] = useState('');
    const add = () => ctx.act(async () => {
      await post('task-add', {
        pipelineId: pid,
        id: opp,
        title: t,
        fecha: d
      });
      setT('');
      setD('');
      await ctx.bump();
    }, 'Tarea añadida');
    return React.createElement("form", {
      className: "row wrap",
      onSubmit: e => {
        e.preventDefault();
        if (t.trim()) add();
      }
    }, React.createElement("input", {
      className: "in grow",
      style: {
        width: 'auto',
        minWidth: 170
      },
      "aria-label": "Nueva tarea",
      placeholder: "Nueva tarea",
      maxLength: "300",
      value: t,
      onChange: e => setT(e.target.value)
    }), React.createElement("input", {
      className: "in",
      type: "date",
      style: {
        width: 150
      },
      "aria-label": "Fecha de la tarea",
      value: d,
      onChange: e => setD(e.target.value)
    }), React.createElement(Btn, {
      disabled: !t.trim(),
      onClick: add
    }, "A\xF1adir tarea"));
  }
  const TaskItem = ({
    ctx,
    pid,
    t,
    children
  }) => React.createElement("div", {
    className: "item"
  }, React.createElement("input", {
    type: "checkbox",
    "aria-label": 'Completar: ' + t.texto,
    checked: !!t.hecha,
    onChange: e => {
      const done = e.target.checked;
      ctx.act(async () => {
        await post('task-done', {
          pipelineId: pid,
          taskId: t.id,
          done
        });
        await ctx.bump();
      }, done ? 'Tarea completada' : 'Tarea reabierta');
    }
  }), React.createElement("div", {
    className: "grow"
  }, React.createElement("span", {
    style: t.hecha ? {
      textDecoration: 'line-through'
    } : undefined
  }, t.texto), React.createElement("div", {
    className: "muted sm"
  }, children, t.fecha ? React.createElement("span", {
    style: !t.hecha && t.fecha < localDay() ? {
      color: 'var(--bad)'
    } : undefined
  }, when(t.fecha + 'T12:00:00')) : 'Sin fecha')), React.createElement(Btn, {
    k: "q",
    "aria-label": 'Borrar tarea: ' + t.texto,
    onClick: () => ctx.act(async () => {
      await post('task-delete', {
        pipelineId: pid,
        taskId: t.id
      });
      await ctx.bump();
    }, 'Tarea borrada')
  }, "Borrar"));
  function Actions({
    ctx
  }) {
    return ctx.cur ? React.createElement(ActionList, {
      key: ctx.cur.id,
      ctx: ctx
    }) : React.createElement(NoPipe, {
      ctx: ctx
    });
  }
  function ActionList({
    ctx
  }) {
    const p = ctx.cur,
      a = ctx.home.acciones.filter(o => o.pipelineId === p.id && !o.siguiente.tareaId),
      [d, err, load] = useLoad(() => get('tasks', {
        id: p.id
      }), [p.id], ctx.ver);
    return React.createElement(React.Fragment, null, React.createElement(Head, {
      t: "Acciones pendientes",
      ctx: p,
      d: "Lo que conviene hacer ahora con cada relaci\xF3n, y por qu\xE9."
    }, React.createElement(Picker, {
      ctx: ctx
    })), React.createElement("div", {
      className: "grid g21"
    }, React.createElement("section", {
      className: "card"
    }, React.createElement("h2", null, "Siguiente acci\xF3n por relaci\xF3n"), React.createElement("div", {
      className: "mt"
    }, a.map(o => React.createElement(ActionRow, {
      key: o.id,
      ctx: ctx,
      o: o
    })), !a.length && React.createElement(Empty, {
      t: "Nada pendiente en este pipeline"
    }))), React.createElement("section", {
      className: "card"
    }, React.createElement("h2", null, "Tareas"), React.createElement("div", {
      className: "mt"
    }, React.createElement(TaskForm, {
      ctx: ctx,
      pid: p.id
    })), React.createElement("div", {
      className: "mt"
    }, !d ? React.createElement(Loading, {
      error: err,
      retry: load
    }) : d.tareas.length ? d.tareas.map(t => React.createElement(TaskItem, {
      key: t.id,
      ctx: ctx,
      pid: p.id,
      t: t
    }, t.opp && React.createElement(React.Fragment, null, React.createElement("button", {
      type: "button",
      className: "inl",
      onClick: () => ctx.open(p.id, t.opp)
    }, t.nombre), " \xB7 "))) : React.createElement(Empty, {
      t: "Sin tareas"
    })))));
  }
  const COLORS = ['#16847c', '#6573b4', '#bd8c3d', '#8a5a83', '#3f7fae', '#a8574a'];
  function ImportConfig({
    ctx
  }) {
    const ref = useRef(null);
    const pick = e => {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      ctx.act(async () => {
        let config;
        try {
          config = JSON.parse(await f.text());
        } catch {
          throw new Error('El archivo no es una configuración de Argos 2.0');
        }
        const r = await post('config-import', {
          config
        });
        await ctx.reload();
        return r;
      }, 'Configuración importada como borrador');
    };
    return React.createElement(React.Fragment, null, React.createElement("input", {
      ref: ref,
      type: "file",
      accept: ".json,application/json",
      hidden: true,
      onChange: pick
    }), React.createElement(Btn, {
      onClick: () => ref.current.click()
    }, "Importar configuraci\xF3n"));
  }
  function NewPipeline({
    ctx
  }) {
    const [name, setName] = useState(''),
      [color, setColor] = useState(COLORS[ctx.live.length % COLORS.length]);
    const create = () => ctx.act(async () => {
      const r = await post('pipeline-create', {
        name,
        color
      });
      await ctx.reload();
      ctx.go('configurar/' + r.id);
    });
    return React.createElement(React.Fragment, null, React.createElement(Head, {
      t: "Nuevo pipeline",
      d: "Una iniciativa comercial con su propio p\xFAblico, cuentas, mensajes y resultados."
    }), React.createElement("div", {
      className: "card",
      style: {
        maxWidth: 620
      }
    }, React.createElement("form", {
      onSubmit: e => {
        e.preventDefault();
      }
    }, React.createElement(Field, {
      label: "\xBFC\xF3mo se llama la iniciativa?",
      placeholder: "Ej. Formaci\xF3n para directivos",
      value: name,
      onChange: setName,
      maxLength: "120",
      autoFocus: true
    }), React.createElement(Colors, {
      v: color,
      on: setColor
    }), React.createElement("div", {
      className: "row wrap"
    }, React.createElement(Btn, {
      k: "p",
      type: "submit",
      disabled: !name.trim(),
      onClick: create
    }, "Continuar"), React.createElement(ImportConfig, {
      ctx: ctx
    })))));
  }
  const Colors = ({
    v,
    on
  }) => React.createElement("div", {
    className: "f"
  }, React.createElement("span", {
    className: "l"
  }, "Color"), React.createElement("div", {
    className: "row"
  }, COLORS.map((c, i) => React.createElement("button", {
    type: "button",
    key: c,
    "aria-label": 'Color ' + (i + 1),
    "aria-pressed": v === c,
    onClick: () => on(c),
    style: {
      width: 30,
      height: 30,
      borderRadius: '50%',
      background: c,
      border: '3px solid #fff',
      boxShadow: v === c ? '0 0 0 2px ' + c : '0 0 0 1px #d5dfe2'
    }
  }))));
  function Pipeline({
    ctx,
    id
  }) {
    const [d, err, load] = useLoad(() => get('pipeline', {
        id
      }), [id], ctx.ver),
      [edit, setEdit] = useState(false),
      [view, setView] = useState(null);
    if (!d) return React.createElement(Loading, {
      error: err,
      retry: load
    });
    const p = d.pipeline,
      m = d.active || d.latest,
      both = async () => {
        await Promise.all([load(), ctx.reload()]);
      };
    const status = (s, ok) => ctx.act(async () => {
      await post('pipeline-update', {
        pipelineId: id,
        status: s
      });
      await both();
    }, ok);
    const pend = d.latest && (!d.active || d.latest.version > d.active.version);
    return React.createElement(React.Fragment, null, React.createElement(Head, {
      t: p.name,
      d: p.description || d.brief.propuestaValor
    }, React.createElement(Status, {
      s: p.status
    }), p.status === 'activo' && React.createElement(Btn, {
      onClick: () => status('pausado', 'Pipeline en pausa')
    }, "Pausar"), p.status === 'pausado' && React.createElement(Btn, {
      onClick: () => status('activo', 'Pipeline activo')
    }, "Reanudar"), p.status === 'archivado' && React.createElement(Btn, {
      onClick: () => status('pausado', 'Pipeline recuperado')
    }, "Recuperar"), React.createElement(Btn, {
      k: "p",
      onClick: () => ctx.go('configurar/' + id)
    }, m ? 'Editar misión' : 'Configurar misión')), pend && React.createElement("div", {
      className: "note warn"
    }, "La misi\xF3n v", d.latest.version, " est\xE1 preparada y espera tu aprobaci\xF3n. ", d.active ? `Sigue vigente la v${d.active.version}.` : '', " ", React.createElement(Btn, {
      k: "q",
      onClick: () => ctx.go('configurar/' + id)
    }, "Revisar")), d.active && p.status !== 'archivado' && React.createElement(Engine, {
      ctx: ctx,
      p: p,
      mission: d.active.mission
    }), React.createElement("div", {
      className: "grid g21"
    }, React.createElement("section", {
      className: "card"
    }, m ? React.createElement(React.Fragment, null, React.createElement("div", {
      className: "row"
    }, React.createElement("h2", {
      className: "grow"
    }, "Misi\xF3n comercial"), React.createElement("span", {
      className: "pill"
    }, "v", m.version, d.active ? ' · vigente' : ' · sin aprobar')), React.createElement(MissionView, {
      m: m.mission
    })) : React.createElement(Empty, {
      t: "Falta definir la misi\xF3n"
    }, "Tres pasos y menos de diez minutos.", React.createElement("br", null), React.createElement(Btn, {
      k: "p",
      onClick: () => ctx.go('configurar/' + id)
    }, "Configurar misi\xF3n"))), React.createElement("div", null, React.createElement("section", {
      className: "card"
    }, React.createElement("h2", null, "Versiones"), React.createElement("div", {
      className: "mt"
    }, d.versions.map(v => React.createElement("div", {
      className: "item",
      key: v.id
    }, React.createElement("div", {
      className: "grow"
    }, React.createElement("b", null, "v", v.version), React.createElement("span", {
      className: "muted"
    }, when(v.created_at), " \xB7 ", {
      ia: 'Preparada con IA',
      reglas: 'Con tus respuestas',
      usuario: 'Editada por ti',
      importada: 'Importada'
    }[v.origin])), d.active && d.active.id === v.id && React.createElement("span", {
      className: "pill ok"
    }, "Vigente"), React.createElement(Btn, {
      k: "q",
      onClick: () => ctx.act(async () => setView(await get('version', {
        id,
        versionId: v.id
      })))
    }, "Ver"))), !d.versions.length && React.createElement("p", {
      className: "muted"
    }, "Sin versiones todav\xEDa."))), React.createElement("section", {
      className: "card"
    }, React.createElement("h2", null, "Base de cuentas"), React.createElement("p", {
      className: "mt"
    }, num(d.cuentas.total), " organizaciones", d.cuentas.v1 ? `, ${num(d.cuentas.v1)} heredadas de Argos original` : '', "."), ctx.status.v1 && React.createElement(V1Import, {
      ctx: ctx,
      d: d,
      reload: both
    })), React.createElement("section", {
      className: "card"
    }, React.createElement("h2", null, "Gestionar"), React.createElement("div", {
      className: "row wrap mt"
    }, React.createElement(Btn, {
      onClick: () => setEdit(true)
    }, "Nombre, color y etapas"), React.createElement(Btn, {
      onClick: () => ctx.act(async () => {
        const c = await get('export', {
          id
        });
        download('argos-' + C.normName(p.name).replace(/ /g, '-') + '.json', c);
      })
    }, "Exportar configuraci\xF3n"), React.createElement(Btn, {
      onClick: () => {
        const name = window.prompt('Nombre del nuevo pipeline (se copia la configuración, no las cuentas):', p.name + ' (copia)');
        if (name) return ctx.act(async () => {
          const r = await post('pipeline-duplicate', {
            pipelineId: id,
            name
          });
          await ctx.reload();
          ctx.go('pipeline/' + r.pipelines[0].id);
        }, 'Configuración copiada');
      }
    }, "Reutilizar en otro"), p.status !== 'archivado' && React.createElement(Btn, {
      k: "d",
      onClick: () => window.confirm(`¿Archivar «${p.name}»? Conservarás sus datos y podrás recuperarlo.`) && status('archivado', 'Pipeline archivado')
    }, "Archivar"))))), edit && React.createElement(EditPipeline, {
      ctx: ctx,
      p: p,
      onClose: () => setEdit(false),
      done: both
    }), view && React.createElement(Drawer, {
      title: 'Misión v' + view.version,
      onClose: () => setView(null)
    }, React.createElement(MissionView, {
      m: view.mission
    }), React.createElement("div", {
      className: "row mt2"
    }, !(d.active && d.active.id === view.id) && React.createElement(Btn, {
      k: "p",
      onClick: async () => {
        if (await ctx.act(async () => {
          await post('mission-approve', {
            pipelineId: id,
            versionId: view.id
          });
          await both();
        }, `Misión v${view.version} vigente`)) setView(null);
      }
    }, "Aprobar esta versi\xF3n"))));
  }
  function EditPipeline({
    ctx,
    p,
    onClose,
    done
  }) {
    const [f, set] = useState({
      name: p.name,
      description: p.description,
      color: p.color,
      stages: p.stages
    });
    const st = (i, x) => set({
      ...f,
      stages: f.stages.map((s, j) => j === i ? {
        ...s,
        ...x
      } : s)
    });
    return React.createElement(Drawer, {
      title: "Nombre, color y etapas",
      onClose: onClose
    }, React.createElement(Field, {
      label: "Nombre",
      value: f.name,
      onChange: v => set({
        ...f,
        name: v
      }),
      maxLength: "120"
    }), React.createElement(Field, {
      label: "Descripci\xF3n breve",
      value: f.description,
      onChange: v => set({
        ...f,
        description: v
      }),
      maxLength: "300"
    }), React.createElement(Colors, {
      v: f.color,
      on: v => set({
        ...f,
        color: v
      })
    }), React.createElement("h3", null, "Etapas del CRM"), React.createElement("p", {
      className: "muted sm",
      style: {
        margin: '4px 0 10px'
      }
    }, "Cambia el nombre u oculta las que no uses. Una etapa oculta sigue visible si contiene relaciones."), f.stages.map((s, i) => React.createElement("div", {
      className: "row",
      key: s.id,
      style: {
        marginBottom: 7
      }
    }, React.createElement("input", {
      className: "in",
      "aria-label": 'Nombre de la etapa ' + (i + 1),
      value: s.label,
      maxLength: "40",
      onChange: e => st(i, {
        label: e.target.value
      })
    }), React.createElement("label", {
      className: "row sm",
      style: {
        whiteSpace: 'nowrap'
      }
    }, React.createElement("input", {
      type: "checkbox",
      checked: s.visible,
      onChange: e => st(i, {
        visible: e.target.checked
      })
    }), "Visible"))), React.createElement("div", {
      className: "mt2"
    }, React.createElement(Btn, {
      k: "p",
      onClick: async () => {
        if (await ctx.act(async () => {
          await post('pipeline-update', {
            pipelineId: p.id,
            ...f
          });
          await done();
        }, 'Cambios guardados')) onClose();
      }
    }, "Guardar")));
  }
  const List = ({
    t,
    v
  }) => v && v.length ? React.createElement("div", {
    className: "mt"
  }, React.createElement("h3", null, t), React.createElement("ul", null, v.map((x, i) => React.createElement("li", {
    key: i
  }, x)))) : null;
  function MissionView({
    m
  }) {
    return React.createElement("div", null, React.createElement("p", {
      className: "mt"
    }, m.resumen), React.createElement("div", {
      className: "mt"
    }, React.createElement("h3", null, "Cliente ideal"), React.createElement("p", null, m.icp.descripcion || React.createElement("span", {
      className: "muted"
    }, "Sin definir")), React.createElement("p", {
      className: "muted sm"
    }, [...m.icp.tiposOrganizacion, ...m.icp.sectores, ...m.icp.geografias].join(' · '))), React.createElement(List, {
      t: "Requisitos obligatorios",
      v: m.elegibilidad
    }), React.createElement(List, {
      t: "Caracter\xEDsticas deseables",
      v: m.icp.deseables
    }), React.createElement(List, {
      t: "Exclusiones",
      v: m.exclusion
    }), React.createElement(List, {
      t: "Hip\xF3tesis de necesidad",
      v: m.hipotesis
    }), React.createElement(List, {
      t: "Se\xF1ales de oportunidad",
      v: m.buyingSignals
    }), React.createElement(List, {
      t: "C\xF3mo se buscar\xE1",
      v: m.estrategiaBusqueda.map(e => e.angulo)
    }), React.createElement(List, {
      t: "Decisores",
      v: m.stakeholders.map(s => `${C.ROLES[s.rol]}: ${s.cargos.join(', ')}`)
    }), React.createElement(List, {
      t: "Fuentes",
      v: m.fuentes
    }), React.createElement("div", {
      className: "mt"
    }, React.createElement("h3", null, "Priorizaci\xF3n"), React.createElement("p", {
      className: "sm"
    }, C.DIMENSIONS.map(d => `${d.label} ${m.scoring[d.id]} %`).join(' · '))), m.aproximacion.enfoque && React.createElement("div", {
      className: "mt"
    }, React.createElement("h3", null, "Aproximaci\xF3n"), React.createElement("p", null, m.aproximacion.enfoque)), React.createElement("div", {
      className: "mt"
    }, React.createElement("h3", null, "Cadencia y l\xEDmite mensual"), React.createElement("p", null, m.cadencia.frecuencia[0].toUpperCase() + m.cadencia.frecuencia.slice(1), ", ", C.DAYS[m.cadencia.dia - 1].toLowerCase(), " a las ", m.cadencia.hora, ":00 \xB7 ", m.cadencia.oportunidadesPorCiclo, " oportunidades por ciclo \xB7 hasta ", num(m.presupuesto.busquedasMes), " b\xFAsquedas web")), React.createElement(List, {
      t: "Supuestos por confirmar",
      v: m.supuestos
    }));
  }
  const KINDS = {
    discovery: 'Buscar organizaciones con señales',
    research: 'Investigar cada organización',
    stakeholders: 'Localizar decisores'
  };
  const RUN = {
    en_curso: ['En curso', 'ok'],
    completada: ['Completada', 'ok'],
    parcial: ['Incompleta', 'warn'],
    fallida: ['Fallida', 'bad'],
    cancelada: ['Cancelada', '']
  };
  const usd = n => (n * 0.01).toLocaleString('es-ES', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }) + ' $';
  const newKey = () => crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random();
  const investigate = (ctx, pipelineId, accountId, kind) => ctx.act(async () => {
    await post('research-one', {
      pipelineId,
      accountId,
      kind,
      key: newKey()
    });
    await ctx.bump();
  }, kind === 'research' ? 'Investigación iniciada' : 'Buscando decisores');
  const runText = r => {
    const s = r.summary || {};
    if (s.tipo === 'individual') return s.nombre;
    if (s.investigadas == null) return r.status === 'cancelada' ? 'Se conserva lo ya encontrado' : '';
    return s.investigadas ? `${s.investigadas} investigadas, ${s.relevantes} relevantes${s.descartadas ? `, ${s.descartadas} descartadas por requisitos` : ''}` : r.status === 'completada' ? 'No aparecieron organizaciones nuevas con una señal clara' : 'Sin organizaciones investigadas';
  };
  const RunRow = ({
    r,
    name
  }) => React.createElement("div", {
    className: "item"
  }, React.createElement("div", {
    className: "grow"
  }, React.createElement("b", null, name || ago(r.started_at)), React.createElement("span", {
    className: "muted"
  }, name ? ago(r.started_at) + ' · ' : '', [runText(r), num(r.busquedas) + ' búsquedas', num(r.tokens) + ' tokens'].filter(Boolean).join(' · ')), r.error && r.status !== 'cancelada' && React.createElement("div", {
    className: "sm",
    style: {
      color: 'var(--bad)'
    }
  }, r.error)), React.createElement("span", {
    className: 'pill ' + RUN[r.status][1]
  }, RUN[r.status][0]));
  function Engine({
    ctx,
    p,
    mission
  }) {
    const [d, err, load] = useLoad(() => get('runs', {
      id: p.id
    }), [p.id], ctx.ver);
    if (!d) return React.createElement("section", {
      className: "card",
      style: {
        marginBottom: 16
      }
    }, React.createElement(Loading, {
      error: err,
      retry: load
    }));
    const plan = C.runPlan(mission),
      live = d.ejecuciones.find(r => r.status === 'en_curso'),
      past = d.ejecuciones.filter(r => r !== live),
      used = d.uso.reduce((a, u) => a + u.searches, 0),
      max = mission.presupuesto.busquedasMes;
    const start = () => {
      if (window.confirm(`Argos usará hasta ${plan.busquedas} búsquedas web (${usd(plan.busquedas)} como máximo, más el uso del modelo) y tardará varios minutos. ¿Empezar?`)) return ctx.act(async () => {
        await post('research-start', {
          pipelineId: p.id,
          key: newKey()
        });
        await ctx.bump();
      }, 'Investigación iniciada');
    };
    return React.createElement("section", {
      className: "card",
      style: {
        marginBottom: 16
      }
    }, React.createElement("div", {
      className: "row wrap"
    }, React.createElement("div", {
      className: "grow"
    }, React.createElement("h2", null, "Investigaci\xF3n"), React.createElement("p", {
      className: "muted sm"
    }, num(used), " de ", num(max), " b\xFAsquedas usadas este mes", !live && used + plan.busquedas > max ? '. Puede que no alcance para una investigación completa.' : '')), live ? React.createElement(Btn, {
      onClick: () => window.confirm('¿Cancelar la investigación? Se conserva lo ya encontrado.') && ctx.act(async () => {
        await post('research-cancel', {
          pipelineId: p.id,
          runId: live.id
        });
        await ctx.bump();
      }, 'Investigación cancelada')
    }, "Cancelar") : React.createElement(Btn, {
      k: "p",
      disabled: p.status !== 'activo' || !ctx.status.ia,
      onClick: start
    }, "Buscar oportunidades")), !ctx.status.ia && React.createElement("div", {
      className: "note warn mt"
    }, "Falta OPENAI_API_KEY en Vercel para poder investigar."), live && React.createElement("div", {
      className: "mt"
    }, p.status === 'pausado' && React.createElement("div", {
      className: "note warn"
    }, "En pausa: continuar\xE1 cuando reanudes el pipeline."), Object.entries(KINDS).map(([k, l]) => {
      const j = live.trabajos.filter(x => x.kind === k),
        done = j.filter(x => ['hecho', 'fallido', 'cancelado'].includes(x.status)).length,
        bad = j.filter(x => x.status === 'fallido').length,
        retry = j.find(x => x.status === 'reintento');
      return live.summary.tipo === 'individual' && !j.length ? null : React.createElement("div", {
        className: "item",
        key: k
      }, React.createElement("div", {
        className: "grow"
      }, React.createElement("b", null, l), React.createElement("span", {
        className: "muted"
      }, j.length ? `${done} de ${j.length}` : 'En espera', bad ? ` · ${bad} con error` : '', retry ? ` · Reintentando: ${retry.error}` : ''), React.createElement("div", {
        className: "pbar mt",
        role: "progressbar",
        "aria-label": l,
        "aria-valuenow": j.length ? Math.round(done / j.length * 100) : 0
      }, React.createElement("i", {
        style: {
          width: (j.length ? done / j.length * 100 : 0) + '%'
        }
      }))));
    }), React.createElement("p", {
      className: "muted sm mt"
    }, "Avanza mientras Argos est\xE9 abierto en cualquier p\xE1gina. Si lo cierras, continuar\xE1 cuando vuelvas.")), past.length > 0 && React.createElement("details", {
      className: "more mt"
    }, React.createElement("summary", null, "\xDAltima: ", RUN[past[0].status][0].toLowerCase(), " \xB7 ", ago(past[0].started_at)), past.slice(0, 5).map(r => React.createElement(RunRow, {
      key: r.id,
      r: r
    }))));
  }
  const TIPO = {
    verificado: ['Verificado', 'ok'],
    estimacion: ['Estimación', 'warn'],
    hipotesis: ['Hipótesis', '']
  };
  const Link = ({
    u,
    children
  }) => C.safeUrl(u) ? React.createElement("a", {
    href: C.safeUrl(u),
    target: "_blank",
    rel: "noopener noreferrer"
  }, children || C.domainOf(u)) : null;
  const CRIT = {
    cumple: ['Cumple', 'ok'],
    no_cumple: ['No cumple', 'bad'],
    por_confirmar: ['Por confirmar', 'warn']
  };
  function Ficha({
    ctx,
    pid,
    id,
    onClose
  }) {
    const [o, err, load] = useLoad(() => get('opportunity', {
        id: pid,
        oppId: id
      }), [pid, id], ctx.ver),
      [why, setWhy] = useState(null),
      [tab, setTab] = useState('r'),
      p = pipeOf(ctx, pid);
    if (!o) return React.createElement(Drawer, {
      title: "Oportunidad",
      onClose: onClose
    }, React.createElement(Loading, {
      error: err,
      retry: load
    }));
    const v = o.valoracion && o.valoracion.items,
      busy = ctx.home.enCurso.some(r => r.pipeline_id === pid),
      can = p.status === 'activo' && ctx.status.ia && !busy;
    const decide = (decision, ok, motivo) => ctx.act(async () => {
      await post('opportunity-decide', {
        pipelineId: pid,
        id,
        decision,
        motivo
      });
      setWhy(null);
      await ctx.bump();
    }, ok);
    const T = ({
        t,
        x
      }) => x ? React.createElement("div", {
        className: "mt"
      }, React.createElement("h3", null, t), React.createElement("p", null, x)) : null,
      open = ['descubierta', 'por_cualificar'].includes(o.etapa);
    return React.createElement(Drawer, {
      title: o.nombre,
      onClose: onClose
    }, React.createElement("div", {
      className: "ctx"
    }, React.createElement(Dot, {
      c: p.color
    }), p.name), React.createElement("p", {
      className: "muted sm"
    }, [o.sector, o.lugar, o.pais].filter(Boolean).join(' · '), " ", o.web && React.createElement(Link, {
      u: o.web
    })), React.createElement("div", {
      className: "row wrap mt"
    }, React.createElement("span", {
      className: "pill"
    }, stageLabel(p, o.etapa)), o.investigadaEn && React.createElement("span", {
      className: 'pill ' + PRIO[o.prioridad][1]
    }, PRIO[o.prioridad][0]), o.elegible && o.elegible !== 'no_elegible' && React.createElement("span", {
      className: 'pill ' + (o.elegible === 'elegible' ? 'ok' : 'warn')
    }, o.elegible === 'elegible' ? 'Cumple los requisitos' : 'Requisitos por confirmar')), o.motivoCierre && React.createElement("div", {
      className: "note mt"
    }, o.motivoCierre), o.siguiente && React.createElement("div", {
      className: "note mt"
    }, React.createElement("b", null, "Siguiente: ", o.siguiente.accion), React.createElement("br", null), o.siguiente.motivo, o.siguiente.mensaje && tab !== 'c' && React.createElement(React.Fragment, null, " ", React.createElement(Btn, {
      k: "q",
      onClick: () => setTab('c')
    }, "Preparar mensaje"))), React.createElement("div", {
      className: "tabs",
      role: "tablist"
    }, [['r', 'Resumen'], ['c', 'Contactar'], ['h', 'Historial y tareas']].map(([k, l]) => React.createElement("button", {
      type: "button",
      role: "tab",
      key: k,
      "aria-selected": tab === k,
      className: tab === k ? 'on' : '',
      onClick: () => setTab(k)
    }, l))), tab === 'c' && React.createElement(Contact, {
      ctx: ctx,
      pid: pid,
      o: o
    }), tab === 'h' && React.createElement(History, {
      ctx: ctx,
      pid: pid,
      o: o
    }), tab === 'r' && React.createElement(React.Fragment, null, React.createElement("div", {
      className: "row wrap mt"
    }, React.createElement("span", {
      className: "sm muted"
    }, "Etapa"), React.createElement(StagePick, {
      ctx: ctx,
      p: p,
      o: o
    })), !o.investigadaEn && React.createElement("div", {
      className: "note mt"
    }, o.descubrimiento ? React.createElement(React.Fragment, null, React.createElement("b", null, "Se\xF1al inicial, sin contrastar:"), " ", o.descubrimiento.senal.hecho, " ", React.createElement(Link, {
      u: o.descubrimiento.senal.url
    }, "Ver fuente")) : 'Todavía no se ha investigado con Argos 2.0.'), React.createElement("div", {
      className: "row wrap mt"
    }, open && React.createElement(Btn, {
      k: "p",
      onClick: () => decide('cualificar', 'Oportunidad cualificada')
    }, "Merece la pena"), (open || ['cualificada', 'stakeholders'].includes(o.etapa)) && React.createElement(Btn, {
      onClick: () => setWhy('')
    }, "Descartar"), o.etapa === 'descartada' && React.createElement(Btn, {
      k: "p",
      onClick: () => decide('recuperar', 'Oportunidad recuperada')
    }, "Recuperar"), React.createElement(Btn, {
      disabled: !can,
      onClick: () => investigate(ctx, pid, o.account_id, 'research')
    }, o.investigadaEn ? 'Volver a investigar' : 'Investigar'), React.createElement(Btn, {
      disabled: !can,
      onClick: () => investigate(ctx, pid, o.account_id, 'stakeholders')
    }, "Buscar decisores")), busy && React.createElement("p", {
      className: "muted sm mt"
    }, "Hay una investigaci\xF3n en curso en este pipeline."), why != null && React.createElement("div", {
      className: "mt"
    }, React.createElement(Field, {
      label: "\xBFPor qu\xE9 la descartas?",
      value: why,
      onChange: setWhy,
      maxLength: "400",
      autoFocus: true
    }), React.createElement(Btn, {
      k: "d",
      disabled: !why.trim(),
      onClick: () => decide('descartar', 'Oportunidad descartada', why)
    }, "Confirmar descarte")), React.createElement(T, {
      t: "Por qu\xE9 ahora",
      x: o.porQueAhora
    }), React.createElement(T, {
      t: "Hip\xF3tesis de necesidad",
      x: o.hipotesis
    }), React.createElement(T, {
      t: "Qu\xE9 podr\xEDamos aportar",
      x: o.solucion
    }), v && React.createElement("div", {
      className: "mt2"
    }, React.createElement("div", {
      className: "row"
    }, React.createElement("h3", {
      className: "grow"
    }, "Valoraci\xF3n"), React.createElement(Score, {
      o: o
    })), v.dimensiones.map(i => React.createElement("div", {
      className: "dim",
      key: i.id
    }, React.createElement("div", {
      className: "row sm"
    }, React.createElement("b", {
      className: "grow"
    }, i.label), React.createElement("span", {
      className: "muted"
    }, i.nivel == null ? 'Sin datos' : `${Math.round(i.nivel)} de 5`, " \xB7 pesa ", i.peso, " %")), React.createElement("div", {
      className: "pbar"
    }, React.createElement("i", {
      style: {
        width: (i.nivel || 0) * 20 + '%'
      }
    })), i.motivo && React.createElement("p", {
      className: "muted sm"
    }, i.motivo))), v.pendientes.length > 0 && React.createElement("p", {
      className: "sm muted"
    }, "No cuenta en el score: ", v.pendientes.join(', ').toLowerCase(), "."), React.createElement("p", {
      className: "sm muted"
    }, "Confianza ", o.confianza, " de 100: ", v.confianza.motivos.join(' · '), ". Valorada con la misi\xF3n v", o.valoracion.version, ".")), v && v.elegibilidad.length > 0 && React.createElement("div", {
      className: "mt2"
    }, React.createElement("h3", null, "Requisitos y exclusiones"), v.elegibilidad.map(i => React.createElement("div", {
      className: "item",
      key: i.id
    }, React.createElement("div", {
      className: "grow"
    }, React.createElement("b", null, i.tipo === 'exclusion' ? 'Exclusión: ' : '', i.texto), React.createElement("span", {
      className: "muted"
    }, i.motivo, " ", React.createElement(Link, {
      u: i.url
    }))), React.createElement("span", {
      className: 'pill ' + CRIT[i.estado][1]
    }, i.tipo === 'exclusion' ? {
      cumple: 'No incurre',
      no_cumple: 'Incurre',
      por_confirmar: 'Por confirmar'
    }[i.estado] : CRIT[i.estado][0])))), o.evidencias.length > 0 && React.createElement("div", {
      className: "mt2"
    }, React.createElement("h3", null, "Pruebas"), o.evidencias.map(e => React.createElement("div", {
      className: "item",
      key: e.id
    }, React.createElement("div", {
      className: "grow"
    }, e.dato, React.createElement("div", {
      className: "muted sm"
    }, e.url ? React.createElement(Link, {
      u: e.url
    }, e.titulo || C.domainOf(e.url)) : 'Sin fuente', e.fecha ? ' · ' + e.fecha : '', e.url && e.traza === 'no_contrastada' ? ' · la fuente no se pudo contrastar' : '')), React.createElement("span", {
      className: 'pill ' + TIPO[e.tipo][1]
    }, TIPO[e.tipo][0])))), React.createElement(List, {
      t: "Por confirmar",
      v: o.dudas
    }), (o.empleados || o.ventas) && React.createElement("p", {
      className: "muted sm mt2"
    }, [o.empleados && num(o.empleados) + ' empleados', o.ventas && (o.ventas / 1e6).toLocaleString('es-ES', {
      maximumFractionDigits: 1
    }) + ' M€ de ventas'].filter(Boolean).join(' · '))));
  }
  function Contact({
    ctx,
    pid,
    o
  }) {
    const usable = o.personas.filter(s => s.verificado && !s.excluida),
      [who, setWho] = useState((usable[0] || {}).id || ''),
      [edit, setEdit] = useState(null),
      closed = C.CLOSED.includes(o.etapa),
      person = usable.find(s => s.id === who) || usable[0];
    const run = (action, x, ok) => ctx.act(async () => {
      const r = await post(action, {
        pipelineId: pid,
        id: o.id,
        ...x
      });
      await ctx.bump();
      return r;
    }, ok);
    return React.createElement(React.Fragment, null, edit ? React.createElement(PersonForm, {
      s: edit,
      run: run,
      onClose: () => setEdit(null)
    }) : React.createElement("div", {
      className: "mt2"
    }, React.createElement("div", {
      className: "row"
    }, React.createElement("h3", {
      className: "grow"
    }, "Personas clave"), React.createElement(Btn, {
      onClick: () => setEdit({})
    }, "A\xF1adir persona")), o.personas.length ? o.personas.map(s => React.createElement("div", {
      className: "item",
      key: s.id,
      style: {
        alignItems: 'flex-start'
      }
    }, React.createElement("div", {
      className: "grow"
    }, React.createElement("b", null, s.nombre), React.createElement("span", {
      className: "muted"
    }, [s.cargo, C.ROLES[s.rol]].filter(Boolean).join(' · ')), React.createElement("div", {
      className: "sm row wrap"
    }, s.perfil && React.createElement(Link, {
      u: s.perfil
    }, "Perfil"), s.fuente && React.createElement(Link, {
      u: s.fuente
    }, "Fuente: ", C.domainOf(s.fuente)), s.email && React.createElement("span", null, s.email), s.telefono && React.createElement("span", null, s.telefono), s.verified_at && React.createElement("span", {
      className: "muted"
    }, "Comprobado el ", when(s.verified_at))), React.createElement("div", {
      className: "row wrap"
    }, React.createElement(Btn, {
      k: "q",
      "aria-label": 'Editar a ' + s.nombre,
      onClick: () => setEdit(s)
    }, "Editar"), s.excluida ? React.createElement(Btn, {
      k: "q",
      onClick: () => window.confirm(`¿Volver a permitir el contacto con ${s.nombre}? Hazlo solo si te lo ha pedido.`) && run('stakeholder-optout', {
        stakeholderId: s.id,
        deshacer: true
      }).then(r => r && ctx.say(r.sigue ? 'Sigue excluida por otra baja: revísala en Motor y gobernanza' : 'Vuelve a ser contactable'))
    }, "Permitir contacto") : React.createElement(Btn, {
      k: "q",
      onClick: () => window.confirm(`¿Marcar a ${s.nombre} como «no contactar» en todos los pipelines? Se descartan sus borradores y el seguimiento previsto.`) && run('stakeholder-optout', {
        stakeholderId: s.id
      }).then(r => r && ctx.say(r.global ? 'No se le volverá a proponer contacto' : 'Marcada aquí. Sin email ni perfil no se puede reconocer en otros pipelines'))
    }, "No contactar"))), React.createElement("span", {
      className: 'pill ' + (s.excluida ? 'bad' : s.verificado ? 'ok' : 'warn')
    }, s.excluida ? 'No contactar' : s.verificado ? 'Cargo verificado' : 'Por verificar'))) : React.createElement("p", {
      className: "muted sm mt"
    }, "Sin personas localizadas. A\xF1ade una o usa \xABBuscar decisores\xBB en el resumen.")), closed ? React.createElement("div", {
      className: "note mt2"
    }, "La oportunidad est\xE1 cerrada. Cambia su etapa para volver a contactar.") : !person ? o.personas.some(s => !s.excluida) && React.createElement("div", {
      className: "note mt2"
    }, "Para preparar un mensaje, comprueba antes el cargo de la persona: pulsa \xABEditar\xBB y conf\xEDrmalo.") : React.createElement("div", {
      className: "mt2"
    }, React.createElement("h3", null, "Mensaje"), React.createElement("div", {
      className: "mt"
    }, React.createElement(Field, {
      label: "Para",
      options: usable.map(s => [s.id, [s.nombre, s.cargo].filter(Boolean).join(', ')]),
      value: person.id,
      onChange: setWho
    })), React.createElement(Composer, {
      key: person.id,
      ctx: ctx,
      o: o,
      person: person,
      run: run
    })));
  }
  function PersonForm({
    s,
    run,
    onClose
  }) {
    const [f, set] = useState({
      nombre: s.nombre || '',
      cargo: s.cargo || '',
      rol: s.rol || '',
      perfil: s.perfil || '',
      email: s.email || '',
      telefono: s.telefono || '',
      idioma: s.idioma || '',
      verificado: !!s.verificado
    });
    const F = (k, label, x) => React.createElement(Field, _extends({
      label: label,
      value: f[k],
      onChange: v => set({
        ...f,
        [k]: v,
        ...(['nombre', 'cargo'].includes(k) ? {
          verificado: false
        } : {})
      })
    }, x));
    return React.createElement("div", {
      className: "card mt2"
    }, React.createElement("h3", {
      style: {
        marginBottom: 12
      }
    }, s.id ? 'Editar persona' : 'Añadir persona'), React.createElement("div", {
      className: "grid g2"
    }, F('nombre', 'Nombre y apellidos', {
      maxLength: 160
    }), F('cargo', 'Cargo', {
      maxLength: 200
    }), F('rol', 'Papel en la decisión', {
      options: [['', 'Sin definir'], ...Object.entries(C.ROLES)]
    }), F('idioma', 'Idioma', {
      options: [['', 'Sin definir'], ...Object.entries(C.LANGUAGES)]
    }), F('perfil', 'Perfil profesional', {
      placeholder: 'linkedin.com/in/…'
    }), F('email', 'Email', {
      type: 'email'
    }), F('telefono', 'Teléfono')), React.createElement("label", {
      className: "row sm"
    }, React.createElement("input", {
      type: "checkbox",
      checked: f.verificado,
      onChange: e => set({
        ...f,
        verificado: e.target.checked
      })
    }), "He comprobado que esta persona ocupa hoy ese cargo"), React.createElement("div", {
      className: "row wrap mt2"
    }, React.createElement(Btn, {
      k: "p",
      disabled: !f.nombre.trim(),
      onClick: async () => {
        if (await run('stakeholder-save', {
          ...f,
          stakeholderId: s.id
        }, 'Persona guardada')) onClose();
      }
    }, "Guardar"), React.createElement(Btn, {
      onClick: onClose
    }, "Cancelar"), s.id && React.createElement(Btn, {
      k: "d",
      onClick: async () => {
        if (window.confirm(`¿Borrar los datos de ${s.nombre}? Si ha pedido no ser contactada, usa «No contactar» para que no se vuelva a proponer.`) && (await run('stakeholder-delete', {
          stakeholderId: s.id
        }, 'Datos borrados'))) onClose();
      }
    }, "Borrar")));
  }
  function Composer({
    ctx,
    o,
    person,
    run
  }) {
    const saved = o.borradores.find(b => b.persona === person.id),
      [tipo, setTipo] = useState(saved ? saved.tipo : o.siguiente && o.siguiente.mensaje || 'invitacion'),
      [lang, setLang] = useState(saved && saved.idioma || person.idioma || 'es'),
      [extra, setExtra] = useState(''),
      [d, setD] = useState(saved ? {
        id: saved.id,
        texto: saved.texto
      } : null),
      [canal, setCanal] = useState('linkedin'),
      [dias, setDias] = useState('7'),
      [reply, setReply] = useState(null);
    const max = C.MESSAGE_TYPES[tipo].max,
      warn = d ? C.reviewMessage(tipo, d.texto) : [],
      p = {
        stakeholderId: person.id
      };
    const gen = async () => {
      const r = await run('draft-generate', {
        ...p,
        tipo,
        idioma: lang,
        indicaciones: extra,
        anterior: d ? d.texto : ''
      });
      if (r) setD(r);
    };
    const save = async ok => {
      const r = await run('draft-save', {
        ...p,
        draftId: d.id,
        tipo,
        idioma: lang,
        texto: d.texto
      }, ok);
      if (r) setD(x => ({
        ...x,
        id: r.id
      }));
      return r;
    };
    const copy = async () => {
      const r = await save();
      if (!r) return;
      try {
        await navigator.clipboard.writeText(d.texto);
      } catch {
        ctx.say('El navegador no permite copiar: selecciona el texto y cópialo', true);
        return;
      }
      await run('draft-copied', {
        draftId: r.id
      }, 'Copiado. Cuando lo envíes, regístralo aquí');
    };
    const sent = async () => {
      const r = await save();
      if (r && (await run('draft-sent', {
        draftId: r.id,
        canal,
        seguimientoDias: dias
      }, 'Envío registrado'))) {
        setD(null);
        setExtra('');
      }
    };
    const answered = async tipoR => {
      if (await run('reply-register', {
        ...p,
        tipo: tipoR,
        texto: reply || '',
        canal
      }, tipoR === 'conexion' ? 'Invitación aceptada' : 'Respuesta registrada')) setReply(null);
    };
    return React.createElement(React.Fragment, null, React.createElement("div", {
      className: "grid g2"
    }, React.createElement(Field, {
      label: "Tipo",
      options: Object.entries(C.MESSAGE_TYPES).map(([k, x]) => [k, x.label]),
      value: tipo,
      onChange: v => {
        setTipo(v);
        setD(null);
      }
    }), React.createElement(Field, {
      label: "Idioma",
      options: Object.entries(C.LANGUAGES),
      value: lang,
      onChange: setLang
    })), React.createElement(Field, {
      label: "Qu\xE9 quieres transmitir (opcional)",
      area: true,
      value: extra,
      onChange: setExtra,
      maxLength: "600",
      placeholder: "Ej. menciona que nos vimos en la feria de Bilbao"
    }), React.createElement("div", {
      className: "row wrap"
    }, React.createElement(Btn, {
      k: d ? '' : 'p',
      disabled: !ctx.status.ia,
      onClick: gen
    }, d ? 'Proponer otra versión' : 'Preparar con IA'), !d && React.createElement(Btn, {
      onClick: () => setD({
        texto: ''
      })
    }, "Escribirlo yo")), d && React.createElement("div", {
      className: "mt2"
    }, React.createElement(Field, {
      label: "Tu mensaje",
      area: true,
      rows: "7",
      value: d.texto,
      onChange: v => setD({
        ...d,
        texto: v
      }),
      hint: `${d.texto.length} de ${max} caracteres. Revísalo antes de enviarlo.`
    }), warn.length > 0 && React.createElement("div", {
      className: "note warn"
    }, React.createElement("ul", null, warn.map(w => React.createElement("li", {
      key: w
    }, w)))), React.createElement("div", {
      className: "row wrap"
    }, React.createElement(Btn, {
      k: "p",
      disabled: !d.texto.trim(),
      onClick: copy
    }, "Copiar"), person.perfil && React.createElement("a", {
      className: "btn",
      href: C.safeUrl(person.perfil),
      target: "_blank",
      rel: "noopener noreferrer"
    }, "Abrir perfil"), React.createElement(Btn, {
      disabled: !d.texto.trim(),
      onClick: () => save('Borrador guardado')
    }, "Guardar borrador"), React.createElement(Btn, {
      k: "q",
      onClick: async () => {
        if (!d.id || (await run('draft-discard', {
          draftId: d.id
        }, 'Borrador descartado'))) setD(null);
      }
    }, "Descartar borrador")), React.createElement("div", {
      className: "card mt2"
    }, React.createElement("h3", null, "\xBFYa lo has enviado?"), React.createElement("p", {
      className: "muted sm",
      style: {
        margin: '4px 0 12px'
      }
    }, "Argos no env\xEDa mensajes: reg\xEDstralo para llevar el seguimiento."), React.createElement("div", {
      className: "grid g2"
    }, React.createElement(Field, {
      label: "Por d\xF3nde",
      options: [['linkedin', 'LinkedIn'], ['email', 'Email']],
      value: canal,
      onChange: setCanal
    }), React.createElement(Field, {
      label: "Recordarme",
      options: [['3', 'En 3 días'], ['7', 'En una semana'], ['14', 'En dos semanas'], ['30', 'En un mes'], ['', 'No hace falta']],
      value: dias,
      onChange: setDias
    })), React.createElement(Btn, {
      disabled: !d.texto.trim(),
      onClick: sent
    }, "Registrar env\xEDo"))), React.createElement("div", {
      className: "mt2"
    }, React.createElement("h3", null, "\xBFTe ha respondido?"), reply == null ? React.createElement("div", {
      className: "row wrap mt"
    }, ['descubierta', 'por_cualificar', 'cualificada', 'stakeholders', 'aproximacion', 'nurturing'].includes(o.etapa) && React.createElement(Btn, {
      onClick: () => answered('conexion')
    }, "Ha aceptado la invitaci\xF3n"), React.createElement(Btn, {
      onClick: () => setReply('')
    }, "Registrar respuesta")) : React.createElement("div", {
      className: "mt"
    }, React.createElement(Field, {
      label: "Qu\xE9 ha dicho",
      area: true,
      rows: "3",
      value: reply,
      onChange: setReply,
      autoFocus: true,
      hint: "Si m\xE1s adelante pides otro mensaje con IA para esta persona, se usar\xE1 como contexto."
    }), React.createElement("div", {
      className: "row"
    }, React.createElement(Btn, {
      k: "p",
      disabled: !reply.trim(),
      onClick: () => answered('respuesta')
    }, "Guardar respuesta"), React.createElement(Btn, {
      onClick: () => setReply(null)
    }, "Cancelar")))));
  }
  function History({
    ctx,
    pid,
    o
  }) {
    const [f, set] = useState({
        kind: 'nota',
        body: '',
        direction: 'saliente',
        stakeholderId: '',
        fecha: localDay()
      }),
      [val, setVal] = useState(o.valor == null ? '' : String(o.valor)),
      closed = C.CLOSED.includes(o.etapa);
    const run = (action, x, ok) => ctx.act(async () => {
        await post(action, {
          pipelineId: pid,
          id: o.id,
          ...x
        });
        await ctx.bump();
      }, ok),
      contact = f.kind !== 'nota';
    return React.createElement(React.Fragment, null, React.createElement("div", {
      className: "grid g2 mt2"
    }, React.createElement(Field, {
      label: "Pr\xF3ximo seguimiento",
      type: "date",
      disabled: closed,
      value: o.seguimiento || '',
      onChange: v => run('opportunity-update', {
        seguimiento: v
      }, v ? 'Seguimiento programado' : 'Seguimiento retirado')
    }), React.createElement(Field, {
      label: "Valor estimado (\u20AC)",
      type: "number",
      min: "0",
      hint: "Estimaci\xF3n tuya.",
      value: val,
      onChange: setVal,
      onBlur: () => val !== (o.valor == null ? '' : String(o.valor)) && run('opportunity-update', {
        valor: val
      }, 'Valor guardado')
    })), React.createElement("h3", null, "Tareas"), React.createElement("div", {
      className: "mt"
    }, React.createElement(TaskForm, {
      ctx: ctx,
      pid: pid,
      opp: o.id
    })), o.tareas.map(t => React.createElement(TaskItem, {
      key: t.id,
      ctx: ctx,
      pid: pid,
      t: t
    })), React.createElement("h3", {
      className: "mt2"
    }, "Anotar"), React.createElement("div", {
      className: "mt"
    }, React.createElement("div", {
      className: "row wrap",
      style: {
        marginBottom: 10
      }
    }, Object.entries(C.CHANNELS).map(([k, l]) => [k, l]).reverse().map(([k, l]) => React.createElement(Btn, {
      key: k,
      k: f.kind === k ? 'p' : '',
      "aria-pressed": f.kind === k,
      onClick: () => set({
        ...f,
        kind: k
      })
    }, l))), React.createElement(Field, {
      label: contact ? 'Qué se ha hablado' : 'Nota interna',
      area: true,
      rows: "3",
      value: f.body,
      onChange: v => set({
        ...f,
        body: v
      }),
      maxLength: "5000"
    }), contact && React.createElement("div", {
      className: "grid g3"
    }, React.createElement(Field, {
      label: "Persona",
      options: [['', 'Sin indicar'], ...o.personas.map(s => [s.id, s.nombre])],
      value: f.stakeholderId,
      onChange: v => set({
        ...f,
        stakeholderId: v
      })
    }), React.createElement(Field, {
      label: "Qui\xE9n inici\xF3",
      options: [['saliente', 'Nosotros'], ['entrante', 'Ellos']],
      value: f.direction,
      onChange: v => set({
        ...f,
        direction: v
      })
    }), React.createElement(Field, {
      label: "Fecha",
      type: "date",
      max: localDay(),
      value: f.fecha,
      onChange: v => set({
        ...f,
        fecha: v
      })
    })), React.createElement(Btn, {
      disabled: !f.body.trim(),
      onClick: async () => {
        if (await run('interaction-add', contact ? f : {
          kind: 'nota',
          body: f.body
        }, 'Guardado en el historial')) set({
          ...f,
          body: ''
        });
      }
    }, "Guardar")), React.createElement("h3", {
      className: "mt2"
    }, "Historial"), React.createElement("div", {
      className: "mt"
    }, o.historial.length ? o.historial.map(h => React.createElement("div", {
      className: "item",
      key: h.id,
      style: {
        alignItems: 'flex-start'
      }
    }, React.createElement("div", {
      className: "grow"
    }, React.createElement("span", {
      className: "muted sm"
    }, when(h.fecha), " \xB7 ", {
      etapa: 'Cambio de etapa',
      baja: 'Baja de contacto'
    }[h.tipo] || C.CHANNELS[h.tipo] || h.tipo, h.sentido ? h.sentido === 'entrante' ? ' recibido' : ' enviado' : '', h.persona ? ' · ' + h.persona : ''), React.createElement("div", {
      className: "pre"
    }, h.texto)), h.tipo !== 'etapa' && React.createElement(Btn, {
      k: "q",
      "aria-label": "Borrar entrada",
      onClick: () => window.confirm('¿Borrar esta entrada del historial?') && run('interaction-delete', {
        interactionId: h.id
      }, 'Entrada borrada')
    }, "Borrar"))) : React.createElement("p", {
      className: "muted sm"
    }, "Todav\xEDa no hay nada anotado.")));
  }
  const V1_PARTS = ['empresas', 'secuencias', 'candidatas', 'ajustes', 'bajas', 'registro', 'motor'];
  function V1Import({
    ctx,
    d,
    reload
  }) {
    const [open, setOpen] = useState(false),
      [pre, setPre] = useState(null),
      [copia, setCopia] = useState(false),
      [prog, setProg] = useState(null),
      [fin, setFin] = useState(null);
    const pid = d.pipeline.id,
      last = d.batches.find(b => b.status !== 'revertida'),
      start = () => {
        setOpen(true);
        setFin(null);
        ctx.act(async () => setPre(await get('v1-preview')));
      };
    const backup = () => ctx.act(async () => {
      const all = {
        formato: 'argos-v1-backup',
        fecha: new Date().toISOString()
      };
      for (const part of V1_PARTS) {
        let off = 0,
          list = null;
        do {
          const r = await get('v1-backup', {
            part,
            offset: off
          });
          if (r.total === undefined) {
            list = r.datos;
            break;
          }
          list = (list || []).concat(r.datos);
          off = r.siguiente;
        } while (off);
        all[part] = list;
      }
      download('argos-original-' + all.fecha.slice(0, 10) + '.json', all);
      setCopia(true);
    }, 'Copia descargada');
    const run = () => ctx.act(async () => {
      const {
        batchId,
        total
      } = await post('v1-start', {
        pipelineId: pid
      });
      let offset = 0,
        r;
      setProg(0);
      try {
        do {
          r = await post('v1-step', {
            pipelineId: pid,
            batchId,
            offset
          });
          offset = r.siguiente;
          setProg(total ? Math.min(1, (offset || total) / total) : 1);
        } while (offset);
      } catch (e) {
        setProg(null);
        throw new Error(e.message + '. Puedes volver a pulsar «Importar»: continuará sin duplicar.');
      }
      setFin(r.stats);
      await reload();
    }, 'Importación completada');
    const undo = async force => {
      const r = await ctx.act(() => post('v1-revert', {
        pipelineId: pid,
        batchId: last.id,
        force
      }));
      if (r && r.confirmar) {
        if (window.confirm(`Has trabajado ${r.trabajadas} de estas relaciones en Argos 2.0 y se perderían. ¿Deshacer igualmente?`)) await undo(true);
      } else if (r) {
        ctx.say('Importación deshecha');
        await reload();
      }
    };
    return React.createElement("div", {
      className: "mt"
    }, last && last.status === 'completada' ? React.createElement(Btn, {
      onClick: () => window.confirm('Se retirarán las cuentas importadas de Argos original. Las bajas de contacto se conservan. ¿Continuar?') && undo()
    }, "Deshacer importaci\xF3n") : React.createElement(Btn, {
      onClick: start
    }, last ? 'Continuar importación' : 'Traer empresas de Argos original'), open && React.createElement(Drawer, {
      title: "Traer empresas de Argos original",
      onClose: () => setOpen(false)
    }, !pre ? React.createElement(Loading, null) : fin ? React.createElement(React.Fragment, null, React.createElement("div", {
      className: "note"
    }, "Importadas ", num(fin.cuentas), " cuentas y ", num(fin.oportunidades), " relaciones activas."), fin.duplicadas.length > 0 && React.createElement(React.Fragment, null, React.createElement("h3", null, "No importadas por compartir web o CIF con otra cuenta"), React.createElement("p", {
      className: "sm muted"
    }, fin.duplicadas.join(' · '))), fin.sinNombre.length > 0 && React.createElement("p", {
      className: "mt"
    }, fin.sinNombre.length, " registros sin nombre, omitidos.")) : React.createElement(React.Fragment, null, React.createElement("p", null, "Se copiar\xE1n a ", React.createElement("b", null, d.pipeline.name), ". Argos original no se modifica."), React.createElement("div", {
      className: "stats mt"
    }, [['Empresas', pre.empresas], ['Con relación activa', pre.conRelacion], ['Ya investigadas', pre.investigadas], ['Bajas de contacto', pre.bajas]].map(([l, n]) => React.createElement("div", {
      key: l
    }, React.createElement("b", null, num(n)), React.createElement("span", null, l)))), React.createElement("ul", {
      className: "mt sm"
    }, React.createElement("li", null, "Las empresas entran como cuentas, no como oportunidades nuevas."), React.createElement("li", null, "Las personas entran sin verificar."), React.createElement("li", null, "Puedes deshacerlo despu\xE9s.")), React.createElement("div", {
      className: "mt2"
    }, React.createElement("h3", null, "1. Guarda una copia"), React.createElement("div", {
      className: "mt"
    }, React.createElement(Btn, {
      onClick: backup
    }, copia ? 'Copia descargada' : 'Descargar copia de seguridad'))), React.createElement("div", {
      className: "mt2"
    }, React.createElement("h3", null, "2. Importa"), React.createElement("div", {
      className: "mt"
    }, prog != null && React.createElement("div", {
      className: "pbar",
      role: "progressbar",
      "aria-valuenow": Math.round(prog * 100),
      style: {
        marginBottom: 12
      }
    }, React.createElement("i", {
      style: {
        width: prog * 100 + '%'
      }
    })), React.createElement(Btn, {
      k: "p",
      disabled: !copia || !pre.empresas,
      onClick: run
    }, "Importar ", num(pre.empresas), " empresas"))))));
  }
  const F1 = [['producto', 'Producto o servicio', 'Qué ofreces, como se lo contarías a un colega.', 'Ej. Programas de liderazgo a medida para empresas industriales', 1], ['propuestaValor', 'Propuesta de valor', 'Qué mejora para el cliente cuando trabaja contigo.', 'Ej. Mandos intermedios que resuelven sin escalar cada decisión', 1], ['problemas', 'Problemas que resuelves', 'Sepáralos con comas.', 'Ej. rotación de mandos, retrasos en proyectos', 1], ['clienteIdeal', 'Cliente ideal', 'Describe a la organización que mejor encaja.', 'Ej. Fabricantes medianos con varias plantas', 1], ['mercados', 'Mercados geográficos', '', 'Ej. España, Portugal']];
  const F2 = [['tiposOrganizacion', 'Tipos de organización', '', 'Ej. fabricantes, distribuidores'], ['stakeholders', 'Con quién quieres hablar', 'Cargos que deciden o influyen.', 'Ej. director de RR. HH., CEO'], ['senales', 'Qué indica que es buen momento', 'Hechos públicos que revelan una necesidad.', 'Ej. nueva planta, nuevo director general, ofertas de empleo de mandos', 1], ['requisitos', 'Requisitos obligatorios', 'Si no se cumple, la organización queda fuera. Pon solo lo imprescindible.', 'Ej. sede en la península', 1], ['exclusiones', 'A quién no buscar', '', 'Ej. administraciones públicas']];
  const F3 = [['sectores', 'Sectores', '', 'Ej. metal, alimentación'], ['deseables', 'Características deseables', 'Suman, pero no excluyen.', 'Ej. más de 100 empleados'], ['fuentes', 'Fuentes prioritarias', 'Webs, asociaciones o publicaciones que conoces.', 'Ej. prensa sectorial, asociaciones de fabricantes']];
  async function officeText(file) {
    const b = new Uint8Array(await file.arrayBuffer()),
      v = new DataView(b.buffer),
      dec = new TextDecoder();
    let e = b.length - 22;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('No se puede leer el archivo');
    const parts = [];
    let o = v.getUint32(e + 16, true);
    for (let i = v.getUint16(e + 10, true); i > 0 && v.getUint32(o, true) === 0x02014b50; i--) {
      const n = v.getUint16(o + 28, true),
        name = dec.decode(b.subarray(o + 46, o + 46 + n));
      if (/^(word\/document|ppt\/slides\/slide\d+)\.xml$/.test(name)) parts.push({
        name,
        m: v.getUint16(o + 10, true),
        c: v.getUint32(o + 20, true),
        l: v.getUint32(o + 42, true)
      });
      o += 46 + n + v.getUint16(o + 30, true) + v.getUint16(o + 32, true);
    }
    parts.sort((x, y) => x.name.localeCompare(y.name, 'en', {
      numeric: true
    }));
    let out = '';
    for (const p of parts) {
      const s = p.l + 30 + v.getUint16(p.l + 26, true) + v.getUint16(p.l + 28, true),
        raw = b.subarray(s, s + p.c);
      const xml = p.m ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : dec.decode(raw);
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      out += [...doc.getElementsByTagName('*')].filter(x => x.localName === 'p').map(x => [...x.getElementsByTagName('*')].filter(t => t.localName === 't').map(t => t.textContent).join('')).filter(Boolean).join('\n') + '\n';
      if (out.length > 60000) break;
    }
    if (!out.trim()) throw new Error('El archivo no contiene texto legible');
    return out.slice(0, 60000);
  }
  const dataUrl = f => new Promise((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = () => no(new Error('No se puede leer el archivo'));
    r.readAsDataURL(f);
  });
  function Wizard({
    ctx,
    id
  }) {
    const [d, err, load] = useLoad(() => get('pipeline', {
      id
    }), [id]);
    if (!d) return React.createElement(Loading, {
      error: err,
      retry: load
    });
    return React.createElement(WizardForm, {
      ctx: ctx,
      d: d,
      reload: load
    });
  }
  function WizardForm({
    ctx,
    d,
    reload
  }) {
    const id = d.pipeline.id,
      ia = ctx.status.ia,
      [b, setB] = useState(d.brief),
      [step, setStep] = useState(d.latest && !d.latest.approved_at ? 2 : 0),
      [sug, setSug] = useState(null),
      [m, setM] = useState(d.latest ? d.latest.mission : null),
      [ver, setVer] = useState(d.latest),
      rev = useRef(d.rev),
      saved = useRef(JSON.stringify(d.brief)),
      file = useRef(null);
    const dirtyM = !!(m && (!ver || JSON.stringify(m) !== JSON.stringify(ver.mission))),
      dirtyB = JSON.stringify(b) !== saved.current;
    useEffect(() => {
      const h = e => {
        if (dirtyM || dirtyB) {
          e.preventDefault();
          e.returnValue = '';
        }
      };
      window.addEventListener('beforeunload', h);
      return () => window.removeEventListener('beforeunload', h);
    }, [dirtyM, dirtyB]);
    const save = async () => {
      const s = JSON.stringify(b);
      if (s === saved.current) return;
      const r = await post('brief-save', {
        pipelineId: id,
        rev: rev.current,
        brief: b
      });
      rev.current = r.rev;
      saved.current = s;
      await ctx.reload();
    };
    const set = (k, v) => setB(x => ({
      ...x,
      [k]: v
    }));
    const to = n => ctx.act(async () => {
      await save();
      setStep(n);
      window.scrollTo(0, 0);
    });
    const suggest = () => ctx.act(async () => {
      await save();
      const r = await post('assist-suggest', {
        pipelineId: id
      });
      setSug(r);
      if (!r.sugerencias.length && !r.preguntas.length && !r.ambiguedades.length) ctx.say('Está claro: no hay nada que añadir');
    });
    const generate = sinIA => {
      if (dirtyM && !window.confirm('Se preparará una versión nueva y perderás los cambios sin guardar de esta. ¿Continuar?')) return;
      return ctx.act(async () => {
        await save();
        const v = await post('mission-generate', {
          pipelineId: id,
          sinIA
        });
        setVer(v);
        setM(v.mission);
      }, 'Misión preparada: revísala antes de aprobar');
    };
    const saveM = async () => {
      if (!dirtyM) return ver;
      const v = await post('mission-save', {
        pipelineId: id,
        mission: m
      });
      setVer(v);
      setM(v.mission);
      return v;
    };
    const approve = () => ctx.act(async () => {
      const v = await saveM();
      await post('mission-approve', {
        pipelineId: id,
        versionId: v.id
      });
      await ctx.reload();
      ctx.go('pipeline/' + id);
    }, 'Misión aprobada');
    const attach = e => {
      const f = e.target.files[0];
      e.target.value = '';
      if (!f) return;
      return ctx.act(async () => {
        let p;
        if (/\.pdf$/i.test(f.name)) {
          if (f.size > 3e6) throw new Error('El PDF supera los 3 MB');
          p = {
            dataUrl: await dataUrl(new Blob([f], {
              type: 'application/pdf'
            }))
          };
        } else if (/\.(docx|pptx)$/i.test(f.name)) p = {
          text: await officeText(f)
        };else if (/\.(txt|md)$/i.test(f.name)) p = {
          text: (await f.text()).slice(0, 60000)
        };else throw new Error('Formatos admitidos: PDF, Word (.docx), PowerPoint (.pptx) y texto');
        await save();
        const r = await post('assist-document', {
          pipelineId: id,
          name: f.name,
          ...p
        });
        set('documentacion', (b.documentacion ? b.documentacion + '\n\n' : '') + f.name + ':\n' + r.resumen);
        setSug({
          sugerencias: r.campos.map(c => ({
            ...c,
            porque: 'Aparece en ' + f.name
          })),
          ambiguedades: [],
          preguntas: []
        });
      }, 'Documento leído: revisa las sugerencias');
    };
    const [reading, setReading] = useState(false);
    const inp = ([k, label, hint, ph, area]) => {
      const s = sug && sug.sugerencias.find(x => x.campo === k),
        a = sug && sug.ambiguedades.find(x => x.campo === k);
      return React.createElement(Field, {
        key: k,
        label: label,
        hint: hint,
        placeholder: ph,
        area: !!area,
        value: b[k],
        onChange: v => set(k, v)
      }, a && React.createElement("div", {
        className: "sug",
        style: {
          background: 'var(--warn-50)',
          borderColor: '#f0dcae'
        }
      }, a.problema), s && s.texto !== b[k] && React.createElement("div", {
        className: "sug"
      }, React.createElement("b", null, "Sugerencia:"), " ", s.texto, React.createElement("div", {
        className: "muted"
      }, s.porque), React.createElement(Btn, {
        onClick: () => {
          set(k, s.texto);
          setSug({
            ...sug,
            sugerencias: sug.sugerencias.filter(x => x !== s)
          });
        }
      }, b[k] ? 'Sustituir' : 'Usar'), " ", React.createElement(Btn, {
        k: "q",
        onClick: () => setSug({
          ...sug,
          sugerencias: sug.sugerencias.filter(x => x !== s)
        })
      }, "Descartar")));
    };
    const help = ia ? React.createElement(Btn, {
        onClick: suggest
      }, "Ay\xFAdame a completarlo") : null,
      missing = C.briefMissing(b);
    return React.createElement(React.Fragment, null, React.createElement(Head, {
      t: b.nombre || 'Configurar misión',
      d: "Descr\xEDbelo con tus palabras; se guarda al cambiar de paso. Nada se activa sin tu aprobaci\xF3n."
    }, React.createElement(Btn, {
      onClick: () => ctx.act(async () => {
        await save();
        if (dirtyM) await saveM();
        ctx.go('pipeline/' + id);
      })
    }, "Guardar y salir")), React.createElement("div", {
      style: {
        maxWidth: 840
      }
    }, React.createElement("div", {
      className: "steps"
    }, ['1. Tu propuesta', '2. A quién buscar', '3. Revisar la misión'].map((t, i) => React.createElement("button", {
      key: t,
      className: i === step ? 'on' : '',
      "aria-current": i === step ? 'step' : undefined,
      onClick: () => i !== step && to(i)
    }, t))), !ia && React.createElement("div", {
      className: "note warn"
    }, "La ayuda de IA no est\xE1 conectada (falta OPENAI_API_KEY). Puedes completar la misi\xF3n a mano."), sug && sug.preguntas.length > 0 && step < 2 && React.createElement("div", {
      className: "note"
    }, React.createElement("b", null, "Para afinar la b\xFAsqueda, aclara:"), React.createElement("ul", null, sug.preguntas.map((q, i) => React.createElement("li", {
      key: i
    }, q))), React.createElement("div", {
      className: "mt"
    }, React.createElement("textarea", {
      className: "in",
      rows: "2",
      "aria-label": "Tus aclaraciones",
      placeholder: "Responde aqu\xED con tus palabras",
      value: b.aclaraciones,
      onChange: e => set('aclaraciones', e.target.value)
    }))), step === 0 && React.createElement("div", {
      className: "card"
    }, inp(['nombre', 'Nombre de la iniciativa', '', '']), F1.map(inp), React.createElement("details", {
      className: "more",
      open: !!b.documentacion
    }, React.createElement("summary", null, "A\xF1adir documentaci\xF3n (opcional)"), React.createElement("p", {
      className: "muted sm"
    }, "PDF, Word, PowerPoint o texto. Se env\xEDa a OpenAI para resumirla; guardamos el resumen, no el archivo."), React.createElement("div", {
      className: "mt"
    }, React.createElement("input", {
      type: "file",
      ref: file,
      hidden: true,
      accept: ".pdf,.docx,.pptx,.txt,.md",
      onChange: async e => {
        setReading(true);
        await attach(e);
        setReading(false);
      }
    }), React.createElement(Btn, {
      disabled: !ia || reading,
      onClick: () => file.current.click()
    }, reading ? React.createElement(React.Fragment, null, React.createElement("span", {
      className: "spin"
    }), "Leyendo\u2026") : 'Elegir archivo')), b.documentacion && React.createElement("div", {
      className: "mt"
    }, React.createElement(Field, {
      label: "Resumen de la documentaci\xF3n",
      area: true,
      rows: "5",
      value: b.documentacion,
      onChange: v => set('documentacion', v)
    }))), React.createElement("div", {
      className: "row wrap mt2"
    }, React.createElement(Btn, {
      k: "p",
      onClick: () => to(1)
    }, "Continuar"), help)), step === 1 && React.createElement("div", {
      className: "card"
    }, F2.map(inp), React.createElement("div", {
      className: "grid g2"
    }, React.createElement(Field, {
      label: "Frecuencia de investigaci\xF3n",
      options: [['semanal', 'Cada semana'], ['quincenal', 'Cada dos semanas'], ['mensual', 'Cada mes']],
      value: b.frecuencia,
      onChange: v => set('frecuencia', v)
    }), React.createElement(Field, {
      label: "Oportunidades por ciclo",
      type: "number",
      min: "1",
      max: "20",
      hint: "Mejor pocas y bien investigadas.",
      value: b.oportunidadesPorCiclo,
      onChange: v => set('oportunidadesPorCiclo', v)
    })), React.createElement("details", {
      className: "more",
      open: F3.some(([k]) => b[k]) || !!(sug && sug.sugerencias.some(s => F3.some(([k]) => k === s.campo)))
    }, React.createElement("summary", null, "M\xE1s detalles (opcional)"), F3.map(inp)), React.createElement("div", {
      className: "row wrap mt2"
    }, React.createElement(Btn, {
      onClick: () => to(0)
    }, "Anterior"), React.createElement(Btn, {
      k: "p",
      onClick: () => to(2)
    }, "Continuar"), help)), step === 2 && React.createElement(React.Fragment, null, missing.length > 0 && React.createElement("div", {
      className: "note warn"
    }, "Para preparar la misi\xF3n completa antes: ", missing.map(k => C.BRIEF_REQUIRED[k].toLowerCase()).join(', '), "."), React.createElement("div", {
      className: "card"
    }, React.createElement("div", {
      className: "row wrap"
    }, React.createElement("div", {
      className: "grow"
    }, React.createElement("h2", null, m ? `Misión v${ver.version}` : 'Prepara la misión'), React.createElement("p", {
      className: "muted sm"
    }, m ? ver.approved_at && !dirtyM ? 'Aprobada. Si la cambias se creará una versión nueva.' : 'Propuesta sin aprobar. Cambia lo que quieras.' : 'Argos convierte tus respuestas en un plan de investigación que podrás editar.')), ia && React.createElement(Btn, {
      k: m ? '' : 'p',
      disabled: missing.length > 0,
      onClick: () => generate(false)
    }, m ? 'Volver a preparar con IA' : 'Preparar con IA'), (!ia || !m) && React.createElement(Btn, {
      k: !ia && !m ? 'p' : '',
      disabled: missing.length > 0,
      onClick: () => generate(true)
    }, m ? 'Rehacer con mis respuestas' : 'Usar solo mis respuestas'))), m && React.createElement(MissionEditor, {
      m: m,
      on: setM
    }), m && React.createElement(Approve, {
      m: m,
      dirty: dirtyM,
      approve: approve,
      save: () => ctx.act(saveM, 'Nueva versión guardada'),
      back: () => to(1)
    }))));
  }
  function Approve({
    m,
    dirty,
    approve,
    save,
    back
  }) {
    const p = C.missionProblems(m);
    return React.createElement("div", {
      className: "card"
    }, p.length > 0 && React.createElement("div", {
      className: "note warn"
    }, React.createElement("b", null, "Antes de aprobar:"), React.createElement("ul", null, p.map(x => React.createElement("li", {
      key: x
    }, x)))), m.supuestos.length > 0 && React.createElement("div", {
      className: "note"
    }, React.createElement("b", null, "La IA ha dado esto por hecho. Al aprobar, lo confirmas:"), React.createElement("ul", null, m.supuestos.map((x, i) => React.createElement("li", {
      key: i
    }, x)))), React.createElement("div", {
      className: "row wrap"
    }, React.createElement(Btn, {
      onClick: back
    }, "Anterior"), React.createElement(Btn, {
      disabled: !dirty,
      onClick: save
    }, "Guardar borrador"), React.createElement(Btn, {
      k: "p",
      disabled: p.length > 0,
      onClick: approve
    }, "Aprobar misi\xF3n")));
  }
  function Lines({
    label,
    hint,
    v,
    on,
    rows
  }) {
    const [t, setT] = useState(v.join('\n')),
      sent = useRef(JSON.stringify(v));
    useEffect(() => {
      if (JSON.stringify(v) !== sent.current) {
        setT(v.join('\n'));
        sent.current = JSON.stringify(v);
      }
    }, [v]);
    return React.createElement(Field, {
      label: label,
      hint: hint || 'Una por línea.',
      area: true,
      rows: rows || Math.max(2, Math.min(8, v.length + 1)),
      value: t,
      onChange: x => {
        setT(x);
        const l = x.split('\n').map(s => s.trim()).filter(Boolean);
        sent.current = JSON.stringify(l);
        on(l);
      }
    });
  }
  function MissionEditor({
    m,
    on
  }) {
    const s = (k, v) => on({
        ...m,
        [k]: v
      }),
      sub = (g, k, v) => on({
        ...m,
        [g]: {
          ...m[g],
          [k]: v
        }
      }),
      n = v => v === '' ? '' : Number(v),
      sum = C.DIMENSIONS.reduce((a, d) => a + (Number(m.scoring[d.id]) || 0), 0),
      upd = (k, i, x) => s(k, m[k].map((e, j) => j === i ? {
        ...e,
        ...x
      } : e)),
      del = (k, i) => s(k, m[k].filter((_, j) => j !== i));
    return React.createElement(React.Fragment, null, React.createElement("div", {
      className: "card"
    }, React.createElement("h2", {
      style: {
        marginBottom: 14
      }
    }, "A qui\xE9n buscamos"), React.createElement(Field, {
      label: "Resumen de la misi\xF3n",
      area: true,
      value: m.resumen,
      onChange: v => s('resumen', v)
    }), React.createElement(Field, {
      label: "Cliente ideal",
      area: true,
      value: m.icp.descripcion,
      onChange: v => sub('icp', 'descripcion', v)
    }), React.createElement("div", {
      className: "grid g2"
    }, React.createElement(Lines, {
      label: "Tipos de organizaci\xF3n",
      v: m.icp.tiposOrganizacion,
      on: v => sub('icp', 'tiposOrganizacion', v)
    }), React.createElement(Lines, {
      label: "Mercados",
      v: m.icp.geografias,
      on: v => sub('icp', 'geografias', v)
    }), React.createElement(Lines, {
      label: "Requisitos obligatorios",
      v: m.elegibilidad,
      on: v => s('elegibilidad', v),
      hint: "Una por l\xEDnea. Si no se cumple, queda fuera."
    }), React.createElement(Lines, {
      label: "Exclusiones",
      v: m.exclusion,
      on: v => s('exclusion', v)
    }), React.createElement(Lines, {
      label: "Caracter\xEDsticas deseables",
      v: m.icp.deseables,
      on: v => sub('icp', 'deseables', v)
    }), React.createElement(Lines, {
      label: "Sectores",
      v: m.icp.sectores,
      on: v => sub('icp', 'sectores', v)
    }))), React.createElement("div", {
      className: "card"
    }, React.createElement("h2", {
      style: {
        marginBottom: 14
      }
    }, "C\xF3mo detectamos la oportunidad"), React.createElement("div", {
      className: "grid g2"
    }, React.createElement(Lines, {
      label: "Se\xF1ales de oportunidad",
      v: m.buyingSignals,
      on: v => s('buyingSignals', v)
    }), React.createElement(Lines, {
      label: "Hip\xF3tesis de necesidad",
      v: m.hipotesis,
      on: v => s('hipotesis', v)
    })), React.createElement(Lines, {
      label: "Fuentes",
      v: m.fuentes,
      on: v => s('fuentes', v)
    }), React.createElement("h3", null, "\xC1ngulos de b\xFAsqueda"), m.estrategiaBusqueda.map((e, i) => React.createElement("div", {
      className: "row mt",
      key: i
    }, React.createElement("input", {
      className: "in",
      "aria-label": 'Ángulo ' + (i + 1),
      value: e.angulo,
      onChange: x => upd('estrategiaBusqueda', i, {
        angulo: x.target.value
      })
    }), React.createElement(Btn, {
      k: "q",
      "aria-label": 'Quitar ángulo ' + (i + 1),
      onClick: () => del('estrategiaBusqueda', i)
    }, "Quitar"))), React.createElement("div", {
      className: "mt"
    }, React.createElement(Btn, {
      onClick: () => s('estrategiaBusqueda', [...m.estrategiaBusqueda, {
        angulo: '',
        consultas: []
      }])
    }, "A\xF1adir \xE1ngulo"))), React.createElement("div", {
      className: "card"
    }, React.createElement("h2", {
      style: {
        marginBottom: 14
      }
    }, "Con qui\xE9n hablamos"), m.stakeholders.map((x, i) => React.createElement("div", {
      className: "row wrap",
      key: i,
      style: {
        marginBottom: 10
      }
    }, React.createElement("select", {
      className: "in",
      style: {
        width: 210
      },
      "aria-label": "Papel en la decisi\xF3n",
      value: x.rol,
      onChange: e => upd('stakeholders', i, {
        rol: e.target.value
      })
    }, Object.entries(C.ROLES).map(([k, l]) => React.createElement("option", {
      key: k,
      value: k
    }, l))), React.createElement(CargoInput, {
      v: x.cargos,
      on: v => upd('stakeholders', i, {
        cargos: v
      })
    }), React.createElement(Btn, {
      k: "q",
      onClick: () => del('stakeholders', i)
    }, "Quitar"))), React.createElement(Btn, {
      onClick: () => s('stakeholders', [...m.stakeholders, {
        rol: 'decisor_funcional',
        cargos: [],
        motivo: ''
      }])
    }, "A\xF1adir perfil"), React.createElement("div", {
      className: "mt2"
    }, React.createElement(Field, {
      label: "C\xF3mo nos acercamos",
      area: true,
      value: m.aproximacion.enfoque,
      onChange: v => sub('aproximacion', 'enfoque', v)
    }), React.createElement(Field, {
      label: "Tono",
      value: m.aproximacion.tono,
      onChange: v => sub('aproximacion', 'tono', v)
    }))), React.createElement("div", {
      className: "card"
    }, React.createElement("details", {
      className: "more",
      style: {
        border: 0,
        padding: 0,
        margin: 0
      },
      open: sum !== 100
    }, React.createElement("summary", null, "Priorizaci\xF3n, horario y l\xEDmites"), React.createElement("div", {
      className: "grid g3"
    }, C.DIMENSIONS.map(x => React.createElement(Field, {
      key: x.id,
      label: x.label + ' (%)',
      type: "number",
      min: "0",
      max: "100",
      value: m.scoring[x.id],
      onChange: v => sub('scoring', x.id, n(v))
    }))), React.createElement("p", {
      className: sum === 100 ? 'muted sm' : 'note bad'
    }, "Suma: ", sum, " %"), React.createElement("div", {
      className: "grid g3 mt"
    }, React.createElement(Field, {
      label: "Prioritaria desde",
      type: "number",
      min: "0",
      max: "100",
      value: m.umbrales.prioritaria,
      onChange: v => sub('umbrales', 'prioritaria', n(v))
    }), React.createElement(Field, {
      label: "Interesante desde",
      type: "number",
      min: "0",
      max: "100",
      value: m.umbrales.cualificada,
      onChange: v => sub('umbrales', 'cualificada', n(v))
    }), React.createElement(Field, {
      label: "Confianza m\xEDnima",
      type: "number",
      min: "0",
      max: "100",
      value: m.umbrales.confianzaMin,
      onChange: v => sub('umbrales', 'confianzaMin', n(v))
    }), React.createElement(Field, {
      label: "Frecuencia",
      options: [['semanal', 'Cada semana'], ['quincenal', 'Cada dos semanas'], ['mensual', 'Cada mes']],
      value: m.cadencia.frecuencia,
      onChange: v => sub('cadencia', 'frecuencia', v)
    }), React.createElement(Field, {
      label: "D\xEDa",
      options: C.DAYS.map((x, i) => [i + 1, x]),
      value: m.cadencia.dia,
      onChange: v => sub('cadencia', 'dia', n(v))
    }), React.createElement(Field, {
      label: "Hora",
      options: Array.from({
        length: 24
      }, (_, i) => [i, i + ':00']),
      value: m.cadencia.hora,
      onChange: v => sub('cadencia', 'hora', n(v))
    }), React.createElement(Field, {
      label: "Oportunidades por ciclo",
      type: "number",
      min: "1",
      max: "20",
      value: m.cadencia.oportunidadesPorCiclo,
      onChange: v => sub('cadencia', 'oportunidadesPorCiclo', n(v))
    }), React.createElement(Field, {
      label: "B\xFAsquedas web al mes",
      hint: `Unos ${num((Number(m.presupuesto.busquedasMes) || 0) * 0.01)} $ en búsquedas, más el uso del modelo.`,
      type: "number",
      min: "0",
      value: m.presupuesto.busquedasMes,
      onChange: v => sub('presupuesto', 'busquedasMes', n(v))
    }), React.createElement(Field, {
      label: "Tokens de IA al mes",
      type: "number",
      min: "0",
      step: "100000",
      value: m.presupuesto.tokensMes,
      onChange: v => sub('presupuesto', 'tokensMes', n(v))
    })))));
  }
  function CargoInput({
    v,
    on
  }) {
    const [t, set] = useState(v.join(', ')),
      sent = useRef(JSON.stringify(v));
    useEffect(() => {
      if (JSON.stringify(v) !== sent.current) {
        set(v.join(', '));
        sent.current = JSON.stringify(v);
      }
    }, [v]);
    return React.createElement("input", {
      className: "in grow",
      style: {
        width: 'auto',
        minWidth: 180
      },
      "aria-label": "Cargos",
      placeholder: "Cargos separados por comas",
      value: t,
      onChange: e => {
        set(e.target.value);
        const l = e.target.value.split(',').map(x => x.trim()).filter(Boolean);
        sent.current = JSON.stringify(l);
        on(l);
      }
    });
  }
  function Governance({
    ctx
  }) {
    const [log, e1, l1] = useLoad(() => get('audit'), []),
      [ex, e2, l2] = useLoad(() => get('exclusions'), []),
      [ru, e3, l3] = useLoad(() => get('runs'), [], ctx.ver),
      [k, setK] = useState('email'),
      [v, setV] = useState(''),
      arch = ctx.home.pipelines.filter(p => p.status === 'archivado');
    const add = () => ctx.act(async () => {
      await post('exclusion-add', {
        kind: k,
        value: v
      });
      setV('');
      await Promise.all([l1(), l2()]);
    }, 'Baja registrada');
    const Conn = ({
      ok,
      t,
      d
    }) => React.createElement("div", {
      className: "item"
    }, React.createElement("div", {
      className: "grow"
    }, React.createElement("b", null, t), React.createElement("span", {
      className: "muted"
    }, d)), React.createElement("span", {
      className: 'pill ' + (ok ? 'ok' : 'warn')
    }, ok ? 'Configurado' : 'Sin configurar'));
    return React.createElement(React.Fragment, null, React.createElement(Head, {
      t: "Motor y gobernanza",
      d: "Conexiones, bajas de contacto y registro de todo lo que ocurre."
    }, React.createElement(ImportConfig, {
      ctx: ctx
    })), React.createElement("div", {
      className: "note"
    }, "Las investigaciones se inician a mano; la programaci\xF3n semanal llega en la fase 4. Argos 2.0 no env\xEDa ning\xFAn mensaje."), React.createElement("div", {
      className: "grid g2"
    }, React.createElement("section", {
      className: "card"
    }, React.createElement("h2", null, "Conexiones"), React.createElement("div", {
      className: "mt"
    }, React.createElement(Conn, {
      ok: ctx.status.base,
      t: "Base de datos",
      d: "Cuentas, relaciones e historial"
    }), React.createElement(Conn, {
      ok: ctx.status.ia,
      t: "OpenAI",
      d: "Asistente e investigaci\xF3n"
    }), React.createElement(Conn, {
      ok: ctx.status.v1,
      t: "Argos original",
      d: "Solo lectura, para importar"
    }))), React.createElement("section", {
      className: "card"
    }, React.createElement("h2", null, "No contactar"), React.createElement("p", {
      className: "muted sm",
      style: {
        margin: '4px 0 12px'
      }
    }, "Se aplica a todos los pipelines."), React.createElement("div", {
      className: "row wrap"
    }, React.createElement("select", {
      className: "in",
      style: {
        width: 130
      },
      "aria-label": "Tipo",
      value: k,
      onChange: e => setK(e.target.value)
    }, React.createElement("option", {
      value: "email"
    }, "Email"), React.createElement("option", {
      value: "perfil"
    }, "LinkedIn"), React.createElement("option", {
      value: "dominio"
    }, "Dominio")), React.createElement("input", {
      className: "in grow",
      style: {
        width: 'auto',
        minWidth: 160
      },
      "aria-label": "Dato a excluir",
      placeholder: {
        email: 'nombre@empresa.com',
        perfil: 'linkedin.com/in/…',
        dominio: 'empresa.com'
      }[k],
      value: v,
      onChange: e => setV(e.target.value)
    }), React.createElement(Btn, {
      disabled: !v.trim(),
      onClick: add
    }, "A\xF1adir")), React.createElement("div", {
      className: "mt"
    }, !ex ? React.createElement(Loading, {
      error: e2,
      retry: l2
    }) : ex.exclusiones.map(x => React.createElement("div", {
      className: "item",
      key: x.id
    }, React.createElement("div", {
      className: "grow"
    }, x.value_key, React.createElement("br", null), React.createElement("span", {
      className: "muted"
    }, when(x.created_at), x.reason ? ' · ' + x.reason : '')), React.createElement(Btn, {
      k: "q",
      onClick: () => window.confirm(`¿Volver a permitir el contacto con ${x.value_key}?`) && ctx.act(async () => {
        await post('exclusion-remove', {
          id: x.id
        });
        await Promise.all([l1(), l2()]);
      }, 'Baja retirada')
    }, "Quitar")))))), React.createElement("div", {
      className: "grid g2 mt2"
    }, React.createElement("section", {
      className: "card"
    }, React.createElement("h2", null, "Consumo de este mes"), React.createElement("div", {
      className: "mt"
    }, !ru ? React.createElement(Loading, {
      error: e3,
      retry: l3
    }) : ru.limites.length || ru.uso.length ? ctx.home.pipelines.map(p => {
      const u = ru.uso.filter(x => x.pipeline_id === p.id),
        l = ru.limites.find(x => x.pipeline_id === p.id),
        n = u.reduce((a, x) => a + x.searches, 0),
        t = u.reduce((a, x) => a + x.tokens, 0);
      return u.length || l ? React.createElement("div", {
        className: "item",
        key: p.id
      }, React.createElement(Dot, {
        c: p.color
      }), React.createElement("div", {
        className: "grow"
      }, React.createElement("b", null, p.name), React.createElement("span", {
        className: "muted"
      }, num(n), l ? ' de ' + num(l.presupuesto.busquedasMes) : '', " b\xFAsquedas (", usd(n), ") \xB7 ", num(t), " tokens"), l && React.createElement("div", {
        className: "pbar mt"
      }, React.createElement("i", {
        style: {
          width: Math.min(100, n / (l.presupuesto.busquedasMes || 1) * 100) + '%'
        }
      })))) : null;
    }) : React.createElement(Empty, {
      t: "Sin consumo este mes"
    })), React.createElement("p", {
      className: "muted sm mt"
    }, "Importe estimado a 10 $ por 1.000 b\xFAsquedas. El coste del modelo va aparte: cons\xFAltalo en OpenAI.")), React.createElement("section", {
      className: "card"
    }, React.createElement("h2", null, "\xDAltimas investigaciones"), React.createElement("div", {
      className: "mt"
    }, !ru ? React.createElement(Loading, {
      error: e3,
      retry: l3
    }) : ru.ejecuciones.length ? ru.ejecuciones.slice(0, 8).map(r => React.createElement(RunRow, {
      key: r.id,
      r: r,
      name: pipeOf(ctx, r.pipeline_id).name
    })) : React.createElement(Empty, {
      t: "Ninguna todav\xEDa"
    })))), arch.length > 0 && React.createElement("section", {
      className: "card mt2"
    }, React.createElement("h2", null, "Pipelines archivados"), React.createElement("div", {
      className: "mt"
    }, arch.map(p => React.createElement("div", {
      className: "item",
      key: p.id
    }, React.createElement(Dot, {
      c: p.color
    }), React.createElement("b", {
      className: "grow"
    }, p.name), React.createElement(Btn, {
      k: "q",
      onClick: () => ctx.go('pipeline/' + p.id)
    }, "Abrir"))))), React.createElement("section", {
      className: "card mt2"
    }, React.createElement("h2", null, "Registro de actividad"), React.createElement("div", {
      className: "mt"
    }, !log ? React.createElement(Loading, {
      error: e1,
      retry: l1
    }) : React.createElement(Activity, {
      ctx: ctx,
      list: log.registro
    }))));
  }
  ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(App, null));
})();
