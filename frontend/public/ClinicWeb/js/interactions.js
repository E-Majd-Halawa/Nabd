'use strict';
/* ==========================================================
   interactions.js — فحص التفاعلات الدوائية داخل الوصفة (قواعد مدمجة، بيانات فقط)
   كل مجموعة = أسماء مواد/أصناف (عربي وإنجليزي) تُطابَق مع اسم الدواء ومفاتيحه.
   لإضافة قاعدة: أضف مجموعة في G ثم سطراً في PAIRS (تفاعل بين مجموعتين) أو DUP (ازدواج داخل المجموعة).
   تنبيه: قائمة مختصرة للتنبيه المبكر، وليست بديلاً عن مرجع دوائي كامل.
   ========================================================== */
const DDI = (() => {
  const G = {
    nsaid:   ['ايبوبروفين', 'ibuprofen', 'ديكلوفيناك', 'diclofenac', 'نابروكسين', 'naproxen', 'اسبرين', 'aspirin', 'كيتورولاك', 'ketorolac', 'ميلوكسيكام', 'meloxicam', 'مضادات الالتهاب'],
    acei:    ['ليزينوبريل', 'lisinopril', 'انالابريل', 'enalapril', 'راميبريل', 'ramipril', 'كابتوبريل', 'captopril', 'لوسارتان', 'losartan', 'فالسارتان', 'valsartan'],
    diur:    ['فوروسيميد', 'furosemide', 'لازكس', 'هيدروكلوروثيازيد', 'hydrochlorothiazide', 'سبيرونولاكتون', 'spironolactone'],
    anticoag:['وارفارين', 'warfarin', 'ريفاروكسابان', 'rivaroxaban', 'ابيكسابان', 'apixaban', 'كلوبيدوغريل', 'clopidogrel', 'هيبارين', 'heparin'],
    steroid: ['بريدنيزولون', 'prednisolone', 'بريدنيزون', 'prednisone', 'ديكساميثازون', 'dexamethasone', 'ميثيل بريدنيزولون'],
    macrolide:['ازيثروميسين', 'azithromycin', 'كلاريثروميسين', 'clarithromycin', 'اريثروميسين', 'erythromycin', 'ماكرولايد'],
    strongmac:['كلاريثروميسين', 'clarithromycin', 'اريثروميسين', 'erythromycin'],
    quinolone:['سيبروفلوكساسين', 'ciprofloxacin', 'ليفوفلوكساسين', 'levofloxacin', 'موكسيفلوكساسين', 'moxifloxacin'],
    metronid:['ميترونيدازول', 'metronidazole', 'فلاجيل', 'flagyl'],
    azole:   ['فلوكونازول', 'fluconazole', 'كيتوكونازول', 'ketoconazole'],
    statin:  ['سيمفاستاتين', 'simvastatin', 'اتورفاستاتين', 'atorvastatin', 'روسوفاستاتين', 'rosuvastatin'],
    penicillin:['اموكسيسيلين', 'amoxicillin', 'اوغمنتين', 'augmentin', 'امبيسيلين', 'ampicillin', 'بنسلين'],
    antihist:['لوراتادين', 'loratadine', 'سيتريزين', 'cetirizine', 'فيكسوفينادين', 'fexofenadine', 'ديسلوراتادين', 'desloratadine'],
    ppi:     ['اوميبرازول', 'omeprazole', 'ايسوميبرازول', 'esomeprazole', 'لانسوبرازول', 'lansoprazole', 'بانتوبرازول', 'pantoprazole'],
    paracet: ['باراسيتامول', 'paracetamol', 'acetaminophen', 'بنادول', 'panadol', 'ادول'],
    betablk: ['بروبرانولول', 'propranolol', 'اتينولول', 'atenolol', 'بيسوبرولول', 'bisoprolol', 'كارفيديلول', 'carvedilol'],
    saba:    ['فنتولين', 'ventolin', 'سالبوتامول', 'salbutamol', 'albuterol'],
    tramadol:['ترامادول', 'tramadol'],
    ssri:    ['سيرترالين', 'sertraline', 'فلوكسيتين', 'fluoxetine', 'اسيتالوبرام', 'escitalopram', 'باروكستين', 'paroxetine'],
    pde5:    ['سيلدينافيل', 'sildenafil', 'تادالافيل', 'tadalafil'],
    nitrate: ['نيتروغليسرين', 'nitroglycerin', 'ايزوسوربايد', 'isosorbide']
  };
  // [مجموعة، مجموعة، الشدة (high/mod)، الرسالة]
  const PAIRS = [
    ['nsaid', 'anticoag', 'high', 'ارتفاع خطر النزف (جهاز هضمي وغيره)'],
    ['nsaid', 'acei', 'mod', 'قد يُضعف مفعول خافض الضغط ويُجهد الكلى'],
    ['nsaid', 'diur', 'mod', 'قد يُضعف مفعول مدرّ البول ويُجهد الكلى'],
    ['nsaid', 'steroid', 'mod', 'ارتفاع خطر قرحة ونزف الجهاز الهضمي'],
    ['nsaid', 'quinolone', 'mod', 'ارتفاع خطر التشنجات'],
    ['anticoag', 'strongmac', 'high', 'يرفع تأثير مميّع الدم ويزيد خطر النزف'],
    ['anticoag', 'metronid', 'high', 'يرفع تأثير مميّع الدم ويزيد خطر النزف'],
    ['anticoag', 'quinolone', 'mod', 'قد يرفع تأثير مميّع الدم'],
    ['anticoag', 'azole', 'high', 'يرفع تأثير مميّع الدم ويزيد خطر النزف'],
    ['anticoag', 'macrolide', 'mod', 'قد يرفع تأثير مميّع الدم'],
    ['strongmac', 'statin', 'high', 'ارتفاع خطر اعتلال العضلات (انحلال الربيدات)'],
    ['macrolide', 'quinolone', 'mod', 'ارتفاع خطر اضطراب نظم القلب (إطالة QT)'],
    ['betablk', 'saba', 'mod', 'حاصرات بيتا قد تُبطل مفعول موسّع القصبات (خصوصاً مرضى الربو)'],
    ['tramadol', 'ssri', 'high', 'خطر متلازمة السيروتونين والتشنجات'],
    ['pde5', 'nitrate', 'high', 'هبوط ضغط حاد قد يهدّد الحياة — ممنوع الجمع'],
    ['ppi', 'anticoag', 'mod', 'الأوميبرازول قد يُضعف مفعول كلوبيدوغريل']
  ];
  const DUP = [['nsaid', 'مضادان للالتهاب غير الستيرويدية'], ['penicillin', 'مضادان حيويان من فصيلة البنسلين'], ['antihist', 'مضادان للحساسية'],
    ['ppi', 'مثبطان لمضخة البروتون'], ['paracet', 'دواءان يحتويان الباراسيتامول (خطر جرعة زائدة)'], ['macrolide', 'مضادان حيويان من الماكروليدات'], ['quinolone', 'مضادان حيويان من الكينولونات']];
  const text = it => { const m = it.med ? DB.find('medicines', it.med) : null; return norm((it.name || '') + ' ' + (m ? m.keys || '' : '')); };
  const inG = (txt, g) => G[g].some(t => txt.includes(norm(t)));
  // items: [{name, med, _new}] — يُرجع التنبيهات التي تخص عنصراً جديداً واحداً على الأقل
  function check(items) {
    const T = items.map(text), out = [], seen = new Set();
    const add = (i, j, sev, msg, kind) => {
      if (!items[i]._new && !items[j]._new) return;
      const k = kind + [i, j].sort() + msg; if (seen.has(k)) return; seen.add(k);
      out.push({ sev, a: items[i].name, b: items[j].name, msg, kind });
    };
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      PAIRS.forEach(([x, y, sev, msg]) => { if ((inG(T[i], x) && inG(T[j], y)) || (inG(T[i], y) && inG(T[j], x))) add(i, j, sev, msg, 'ddi'); });
      DUP.forEach(([g, msg]) => { if (inG(T[i], g) && inG(T[j], g)) add(i, j, 'mod', 'ازدواج علاجي: ' + msg, 'dup'); });
      if (norm(items[i].name) === norm(items[j].name)) add(i, j, 'mod', 'نفس الدواء مكرر بتركيزين مختلفين', 'dup');
    }
    return out.sort((a, b) => (a.sev === 'high' ? 0 : 1) - (b.sev === 'high' ? 0 : 1));
  }
  const html = (list, ic) => list.length ? `<div class="ddi-box">${list.map(x => `<div class="alert-box ${x.sev === 'high' ? 'danger' : 'warn'}">${ic}<div><strong>${x.sev === 'high' ? 'تفاعل شديد' : x.kind === 'dup' ? 'ازدواج' : 'تفاعل متوسط'}:</strong> ${esc(x.a)} + ${esc(x.b)}<br><span class="muted">${esc(x.msg)}</span></div></div>`).join('')}</div>` : '';
  return { check, html };
})();
