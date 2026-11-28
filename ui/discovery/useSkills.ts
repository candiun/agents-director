import { useCallback, useEffect, useRef, useState } from "react";
import { type PopularRange, type Skill, type SkillDocument } from "./skills";
import { library } from "../library";

interface Options {
  onReference?: (skill: Skill, document: SkillDocument) => void;
}

export function useSkills({ onReference }: Options) {
  const [searchQuery, setSearchQuery] = useState("");
  const [items, setItems] = useState<Skill[]>([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [failedRequest, setFailedRequest] = useState<{
    query: string;
    offset: number;
  }>();
  const [failedSkill, setFailedSkill] = useState<Skill>();
  const [selected, setSelected] = useState<{
    skill: Skill;
    document: SkillDocument;
  }>();
  const loading = useRef(false);

  const [popular, setPopular] = useState<Skill[]>([]);
  const [popularRange, setPopularRange] = useState<PopularRange>("30d");
  const [popularLoading, setPopularLoading] = useState(true);
  const [popularError, setPopularError] = useState(false);
  const [popularRetry, setPopularRetry] = useState(0);

  const load = useCallback(async (search: string, nextOffset: number) => {
    if (loading.current) return;
    loading.current = true;
    setBusy(true);
    setError("");
    setFailedSkill(undefined);

    try {
      const result = await library.searchSkills(search, nextOffset);
      setItems((previous) => {
        const combined =
          nextOffset === 0 ? result.items : [...previous, ...result.items];
        return Array.from(
          new Map(combined.map((item) => [item.slug, item])).values(),
        );
      });
      setSearchQuery(search);
      setOffset(nextOffset);
      setHasMore(result.has_more);
      setFailedRequest(undefined);
    } catch (reason) {
      setError(String(reason));
      setFailedRequest({ query: search, offset: nextOffset });
    } finally {
      loading.current = false;
      setBusy(false);
    }
  }, []);

  const preview = useCallback(
    async (skill: Skill, reference = false) => {
      if (loading.current) return;
      loading.current = true;
      setBusy(true);
      setError("");
      setFailedRequest(undefined);

      try {
        const document = await library.previewSkill(skill.slug);
        if (reference && onReference) onReference(skill, document);
        else setSelected({ skill, document });
      } catch (reason) {
        setError(String(reason));
        setFailedSkill(skill);
      } finally {
        loading.current = false;
        setBusy(false);
      }
    },
    [onReference],
  );

  const loadMore = useCallback(() => {
    if (!error && hasMore) void load(searchQuery, offset + 20);
  }, [error, hasMore, load, offset, searchQuery]);

  useEffect(() => {
    void load("", 0);
  }, [load]);

  useEffect(() => {
    let active = true;
    setPopularLoading(true);
    setPopularError(false);
    setPopular([]);

    void library
      .popularSkills(popularRange)
      .then((result) => {
        if (active) setPopular(result);
      })
      .catch(() => {
        if (active) setPopularError(true);
      })
      .finally(() => {
        if (active) setPopularLoading(false);
      });

    return () => {
      active = false;
    };
  }, [popularRange, popularRetry]);

  return {
    searchQuery,
    items,
    offset,
    hasMore,
    error,
    busy,
    failedRequest,
    failedSkill,
    selected,
    setSelected,
    load,
    loadMore,
    preview,
    popular,
    popularRange,
    setPopularRange,
    popularLoading,
    popularError,
    retryPopular: () => setPopularRetry((value) => value + 1),
  };
}
