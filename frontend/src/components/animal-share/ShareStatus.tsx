/** Le lien en clair, à sélectionner quand la copie est refusée. */
export function ShareLinkText({ url }: { url: string }) {
  return <p className="m-0 select-all text-ui wrap-anywhere text-ink">{url}</p>;
}

/** Zone d'annonce toujours présente : son contenu change, le lecteur d'écran le lit. */
export function ShareStatus({ status }: { status: { text: string; failed: boolean } | null }) {
  return (
    <p role="status" className={`m-0 text-ui font-medium empty:hidden ${status?.failed ? 'text-danger' : 'text-ok'}`}>
      {status?.text}
    </p>
  );
}
