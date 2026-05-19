/**
 * Gmail自動振り分けスクリプト
 *
 * 仕事/個人メールを件名・送信元・宛先で自動ラベル付け。
 * CONFIG を編集して運用する。
 */

const CONFIG = {
  // ラベル名（階層は "/" で表現。存在しなければ自動作成）
  labels: {
    workRequest: '仕事/依頼',
    work:        '仕事',
    personal:    '個人',
    pending:     '要確認',
  },

  // 仕事メール判別ルール（いずれかに当てはまれば「仕事」扱い）
  workRules: {
    // 件名にこれらのキーワードが含まれていれば「仕事/依頼」
    subjectKeywords: [
      'お仕事', 'ご依頼', '依頼', '案件', '見積', 'お見積',
      'ご相談', '発注', '納期', '請求', '契約', '打ち合わせ',
      'お打合せ', 'ミーティング', 'MTG',
    ],

    // 送信元ドメイン（@より後ろ部分のみ。サブドメインも含めて部分一致）
    senderDomains: [
      // 'example.co.jp',
      // 'client-company.com',
    ],

    // 完全一致または部分一致する送信者メールアドレス
    senderAddresses: [
      // 'taro.yamada@example.co.jp',
    ],

    // 自分の仕事用アドレス（このアドレス宛なら仕事扱い）
    myWorkAddresses: [
      // 'work@example.com',
    ],
  },

  // 個人メール判別ルール（仕事ルールに当たらず、これに当たれば「個人」）
  personalRules: {
    senderDomains: [
      // 'gmail.com',  // 友人など
    ],
    senderAddresses: [],
  },

  // 一度に処理する未読スレッド数の上限
  maxThreadsPerRun: 100,

  // 受信トレイから外す（アーカイブ）か。最初は false 推奨（見える所に置く）
  archiveAfterLabel: false,

  // 振り分け済みかをチェックするため、処理済みラベルを付ける
  processedLabelName: '__振り分け済み',
};


/**
 * メインエントリ。トリガーから定期実行する関数。
 */
function organizeInbox() {
  ensureLabels_();
  const processed = getLabel_(CONFIG.processedLabelName);

  // 未処理のスレッドだけ拾う
  const query = `in:inbox -label:${quoteLabel_(CONFIG.processedLabelName)}`;
  const threads = GmailApp.search(query, 0, CONFIG.maxThreadsPerRun);

  let counts = { work: 0, workRequest: 0, personal: 0, pending: 0 };

  threads.forEach(thread => {
    const category = classifyThread_(thread);
    applyLabel_(thread, category);
    thread.addLabel(processed);
    if (CONFIG.archiveAfterLabel && category !== 'pending') {
      thread.moveToArchive();
    }
    counts[category]++;
  });

  console.log(`処理 ${threads.length} 件: ` + JSON.stringify(counts));
}


/**
 * スレッドを分類して 'workRequest' | 'work' | 'personal' | 'pending' を返す。
 */
function classifyThread_(thread) {
  const msg = thread.getMessages()[0];
  const from = (msg.getFrom() || '').toLowerCase();
  const subject = (thread.getFirstMessageSubject() || '').toLowerCase();
  const to = (msg.getTo() || '').toLowerCase();
  const cc = (msg.getCc() || '').toLowerCase();
  const recipients = to + ',' + cc;

  const w = CONFIG.workRules;

  // 1. 件名キーワード → 仕事/依頼
  if (w.subjectKeywords.some(k => subject.includes(k.toLowerCase()))) {
    return 'workRequest';
  }

  // 2. 自分の仕事用アドレス宛 → 仕事
  if (w.myWorkAddresses.some(a => recipients.includes(a.toLowerCase()))) {
    return 'work';
  }

  // 3. 送信元アドレス → 仕事
  if (w.senderAddresses.some(a => from.includes(a.toLowerCase()))) {
    return 'work';
  }

  // 4. 送信元ドメイン → 仕事
  const fromDomain = extractDomain_(from);
  if (fromDomain && w.senderDomains.some(d => fromDomain.includes(d.toLowerCase()))) {
    return 'work';
  }

  // 5. 個人ルール
  const p = CONFIG.personalRules;
  if (p.senderAddresses.some(a => from.includes(a.toLowerCase()))) return 'personal';
  if (fromDomain && p.senderDomains.some(d => fromDomain.includes(d.toLowerCase()))) {
    return 'personal';
  }

  // 6. どれにも当てはまらない → 要確認
  return 'pending';
}


function applyLabel_(thread, category) {
  const name =
    category === 'workRequest' ? CONFIG.labels.workRequest :
    category === 'work'        ? CONFIG.labels.work :
    category === 'personal'    ? CONFIG.labels.personal :
                                 CONFIG.labels.pending;
  thread.addLabel(getLabel_(name));
}


/**
 * 設定で指定したラベルを全部作成する（初回セットアップ用）。
 * 手動で1度だけ実行してください。
 */
function setupLabels() {
  ensureLabels_();
  console.log('ラベル作成完了');
}


/**
 * 定期実行トリガーを登録する（手動で1度だけ実行）。
 * 既存の同名トリガーは消してから作り直す。
 */
function installTrigger() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'organizeInbox')
    .forEach(t => ScriptApp.deleteTrigger(t));

  ScriptApp.newTrigger('organizeInbox')
    .timeBased()
    .everyMinutes(10)
    .create();

  console.log('10分ごとの定期実行を登録しました');
}


/**
 * トリガーを削除する（運用停止用）。
 */
function uninstallTrigger() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'organizeInbox')
    .forEach(t => ScriptApp.deleteTrigger(t));
  console.log('トリガー削除完了');
}


// ---------- helpers ----------

function ensureLabels_() {
  Object.values(CONFIG.labels).forEach(getLabel_);
  getLabel_(CONFIG.processedLabelName);
}

function getLabel_(name) {
  return GmailApp.getUserLabelByName(name) || GmailApp.createLabel(name);
}

function extractDomain_(fromHeader) {
  const m = fromHeader.match(/@([a-z0-9.\-]+)/i);
  return m ? m[1].toLowerCase() : '';
}

function quoteLabel_(name) {
  // 検索クエリ内でスペースや日本語を安全に扱うため引用
  return '"' + name + '"';
}
