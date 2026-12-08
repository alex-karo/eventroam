export function DiscoveryNotices({
  searchError,
  searchErrorId,
  urlError,
  disabled,
  onClear,
}: Readonly<{
  searchError: string | null;
  searchErrorId: string;
  urlError: string | null;
  disabled?: boolean;
  onClear: () => void;
}>) {
  if (!searchError && !urlError) {
    return null;
  }

  return (
    <div className="discovery-notices">
      {searchError && (
        <div id={searchErrorId} className="notice" role="alert">
          <p>{searchError}</p>
        </div>
      )}
      {urlError && (
        <div className="notice" role="alert">
          <p>{urlError}</p>
          <button type="button" onClick={onClear} disabled={disabled}>
            Reset invalid filters
          </button>
        </div>
      )}
    </div>
  );
}
