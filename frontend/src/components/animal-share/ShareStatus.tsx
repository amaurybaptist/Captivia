/** Zone d'annonce toujours présente : son contenu change, le lecteur d'écran le lit. */
export function ShareStatus({ status }: { status: { text: string; failed: boolean } | null }) {
  return (
    <p role="status" className={`m-0 text-ui font-medium empty:hidden ${status?.failed ? 'text-danger' : 'text-ok'}`}>
      {status?.text}
    </p>
  );
}
