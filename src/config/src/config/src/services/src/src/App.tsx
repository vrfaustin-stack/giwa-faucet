        {gradStatus && (
          <div style={{ padding: 12, background: '#f1f5f9', borderRadius: 6, marginBottom: 12 }}>
            <div style={{ fontSize: 14 }}>
              <strong>
                Statut :{' '}
                {gradStatus.status === 1
                  ? 'Courbe Active'
                  : gradStatus.status === 2
                  ? 'Prêt à migrer (Objectif atteint)'
                  : 'Gradué vers Pool ARL'}
              </strong>{' '}
              ({gradStatus.quoteReserveEth} / {gradStatus.targetReserveEth} WETH — {gradStatus.progressPercent.toFixed(1)}%)
            </div>
            <div style={{ height: 10, background: '#cbd5e1', borderRadius: 5, marginTop: 8 }}>
              <div
                style={{
                  width: `${gradStatus.progressPercent}%`,
                  height: '100%',
                  background: gradStatus.status >= 2 ? '#16a34a' : '#2563eb',
                  borderRadius: 5,
                }}
              />
            </div>

            {gradStatus.status === 2 && (
              <button
                style={{ marginTop: 10, background: '#16a34a', color: '#fff', padding: '8px 14px' }}
                onClick={async () => {
                  const plan = await planCurveGraduation(activeCurve as Address);
                  setPendingPlan(plan);
                }}
              >
                Prévisualiser la Graduation (ALC -&gt; ARL)
              </button>
            )}

            {gradStatus.status === 3 && gradStatus.canonicalPool && (
              <p style={{ margin: '8px 0 0', color: '#16a34a' }}>
                Pool ARL actif : <code>{gradStatus.canonicalPool}</code>
              </p>
            )}
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <select value={tradeSide} onChange={(e) => setTradeSide(e.target.value as 'BUY' | 'SELL')}>
            <option value="BUY">Acheter (WETH)</option>
            <option value="SELL">Vendre (Jeton)</option>
          </select>
          <input
            type="text"
            value={tradeAmount}
            onChange={(e) => setTradeAmount(e.target.value)}
            placeholder="Montant"
          />
          <button
            disabled={!account || !activeCurve || !selectedPreset}
            onClick={async () => {
              if (!account || !selectedPreset) return;
              const plan = await planCurveTrade({
                curveAddress: activeCurve as Address,
                tokenAddress: activeToken as Address,
                traderAddress: account,
                side: tradeSide,
                amountDecimal: tradeAmount,
                slippageBps: 100,
                feePreset: selectedPreset,
              });
              setPendingPlan(plan);
            }}
          >
            Coter &amp; Prévisualiser {tradeSide}
          </button>
        </div>
      </section>

      <section style={{ marginTop: 16, padding: 14, border: '1px solid #e2e8f0', borderRadius: 8 }}>
        <h3 style={{ marginTop: 0 }}>3. Réclamer les frais (FeeVault)</h3>
        <input
          style={{ width: '100%', marginBottom: 10 }}
          placeholder="Adresse FeeVault (0x...)"
          value={feeVaultAddr}
          onChange={(e) => setFeeVaultAddr(e.target.value)}
        />
        <button
          disabled={!account || !feeVaultAddr}
          onClick={async () => {
            if (!account) return;
            const amount = await getClaimableFees(feeVaultAddr as Address, account);
            const plan = await planFeeClaim(feeVaultAddr as Address, amount);
            setPendingPlan(plan);
          }}
        >
          Vérifier &amp; Prévisualiser le retrait WETH
        </button>
      </section>

      {pendingPlan && (
        <section
          style={{
            marginTop: 20,
            padding: 16,
            border: '2px solid #2563eb',
            background: '#eff6ff',
            borderRadius: 8,
          }}
        >
          <h3 style={{ marginTop: 0, color: '#1e3a8a' }}>
            Aperçu de la transaction (Confirmation requise)
          </h3>
          <ul style={{ lineHeight: 1.7 }}>
            <li><strong>Action :</strong> {pendingPlan.summary}</li>
            <li><strong>Contrat cible :</strong> <code>{pendingPlan.to}</code></li>
            <li><strong>Entrée :</strong> {pendingPlan.expectedInputFormatted}</li>
            <li><strong>Sortie estimée :</strong> {pendingPlan.expectedOutputFormatted}</li>
            {pendingPlan.minimumReceivedFormatted && (
              <li><strong>Minimum reçu :</strong> {pendingPlan.minimumReceivedFormatted}</li>
            )}
            <li><strong>Frais estimés :</strong> {pendingPlan.expectedFeesFormatted}</li>
          </ul>

          {pendingPlan.warnings.map((w, idx) => (
            <p key={idx} style={{ color: '#b45309', fontWeight: 600 }}>
              ⚠ {w}
            </p>
          ))}

          <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
            <button
              onClick={executeConfirmedPlan}
              style={{ background: '#2563eb', color: '#fff', padding: '10px 16px', fontWeight: 600 }}
            >
              Confirmer &amp; Signer
            </button>
            <button onClick={() => setPendingPlan(null)} style={{ padding: '10px 16px' }}>
              Annuler
            </button>
          </div>
        </section>
      )}

      {statusMessage && (
        <p style={{ marginTop: 16, padding: 12, background: '#f1f5f9', borderRadius: 6 }}>
          {statusMessage}
        </p>
      )}
    </div>
  );
}
