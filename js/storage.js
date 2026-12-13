"use strict";
/*
 * localStorage を使ったキャッシュと検索履歴。
 * localStorage が使えない環境(プライベートモードなど)でもエラーにしない。
 */
(function () {
  const S = (window.Sebango = window.Sebango || {});

  const PREFIX = "sebango:";
  const CACHE_VERSION = 5; // 保存する形を変えたら上げる(古いキャッシュは使われなくなる)
  const DAY_MS = 24 * 60 * 60 * 1000;
  const HISTORY_KEY = PREFIX + "history";
  const HISTORY_MAX = 8;

  function read(key) {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function write(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      // 容量オーバーなどは無視する(キャッシュがなくても動く)
    }
  }

  /** 24時間以内に保存したものだけを返す */
  function getCache(key) {
    const entry = read(PREFIX + "cache:" + key);
    if (!entry || entry.v !== CACHE_VERSION || Date.now() - entry.t > DAY_MS) return null;
    return entry.data;
  }

  function setCache(key, data) {
    write(PREFIX + "cache:" + key, { v: CACHE_VERSION, t: Date.now(), data });
  }

  /** @returns {Array<{id:string, name:string}>} */
  function getHistory() {
    const list = read(HISTORY_KEY);
    return Array.isArray(list) ? list.filter((h) => h && typeof h.id === "string" && typeof h.name === "string") : [];
  }

  /** 見た選手を履歴の先頭に入れる */
  function addHistory(id, name) {
    const list = getHistory().filter((h) => h.id !== id);
    list.unshift({ id, name });
    write(HISTORY_KEY, list.slice(0, HISTORY_MAX));
  }

  function clearHistory() {
    try {
      window.localStorage.removeItem(HISTORY_KEY);
    } catch (e) {
      // 何もしない
    }
  }

  S.storage = { getCache, setCache, getHistory, addHistory, clearHistory };
})();
