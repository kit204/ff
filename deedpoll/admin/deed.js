// The deed poll itself: full legal wording for an adult, or for a parent on behalf of a child under 16.
// Deed.render(order, { proof }) returns the HTML of one A4 page. Every value is escaped.
(function (root) {
  "use strict";
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const N = (s) => `<strong class="dp-name">${esc(String(s || "").toUpperCase())}</strong>`;
  const blank = (label, wide) => `<div class="dp-line${wide ? " dp-line-wide" : ""}"><span></span><em>${esc(label)}</em></div>`;
  const seal = `<svg class="dp-seal" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18" fill="#a3312a"/><circle cx="20" cy="20" r="11.5" fill="none" stroke="#fff" stroke-width="2"/></svg>`;

  function witness(n) {
    return `<div class="dp-witness">
      <p class="dp-small">In the presence of${n ? ` (witness ${n})` : ""}:</p>
      ${blank("Witness signature")}${blank("Witness full name")}${blank("Witness address", true)}
    </div>`;
  }

  function render(o, opts = {}) {
    const address = [o.addr1, o.town, o.postcode].filter(Boolean).join(", ");
    const cit = o.british ? ", a British citizen," : "";
    const OLD = N(o.old_name), NEW = N(o.new_name);
    const dated = `<p class="dp-dated">SIGNED AS A DEED THIS <span class="dp-fill"></span> DAY OF <span class="dp-fill dp-fill-wide"></span> IN THE YEAR <span class="dp-fill"></span></p>`;
    let body;
    if (o.who === "child") {
      const P = N(o.parent_name);
      body = `
        <p>BY THIS DEED OF CHANGE OF NAME made by me the undersigned ${P} of ${esc(address)}, on behalf of my child ${NEW}${cit} formerly known as ${OLD}, a minor under the age of sixteen years.</p>
        <p>I HEREBY DECLARE AS FOLLOWS:</p>
        <ol>
          <li>I ABSOLUTELY and ENTIRELY RENOUNCE, RELINQUISH and ABANDON on behalf of my said child the use of the former name of ${OLD} and assume, adopt and determine to take and use on behalf of my said child from the date hereof the name of ${NEW} in substitution for the former name of ${OLD}.</li>
          <li>My said child SHALL AT ALL TIMES HEREAFTER in all records, deeds, documents and other writings and in all actions and proceedings, as well as in all dealings and transactions and on all occasions whatsoever, use and subscribe the said name of ${NEW} as their name in substitution for the former name of ${OLD} so relinquished as aforesaid, to the intent that my said child may hereafter be called, known or distinguished not by the former name of ${OLD} but by the assumed name of ${NEW} only.</li>
          <li>I AUTHORISE AND REQUIRE all persons at all times to designate, describe and address my said child by the assumed name of ${NEW}.</li>
          <li>I DECLARE that I have parental responsibility for my said child, and that every other person with parental responsibility for my said child consents to this change of name.</li>
        </ol>
        <p>IN WITNESS whereof I have hereunto subscribed my name.</p>
        ${dated}
        <div class="dp-signs">
          <div class="dp-sign">
            <p class="dp-small">Signed as a deed by the above named ${P}:</p>
            ${blank("Signature of parent")}
            ${witness(1)}
          </div>
          <div class="dp-sign">
            <p class="dp-small">Signed as a deed by a second person with parental responsibility, who consents to this change of name (if there is one):</p>
            ${blank("Signature")}${blank("Full name")}
            ${witness(2)}
          </div>
        </div>`;
    } else {
      body = `
        <p>BY THIS DEED OF CHANGE OF NAME made by me the undersigned ${NEW} of ${esc(address)}${cit} formerly known as ${OLD}.</p>
        <p>I HEREBY DECLARE AS FOLLOWS:</p>
        <ol>
          <li>I ABSOLUTELY and ENTIRELY RENOUNCE, RELINQUISH and ABANDON the use of my said former name of ${OLD} and assume, adopt and determine to take and use from the date hereof the name of ${NEW} in substitution for my former name of ${OLD}.</li>
          <li>I SHALL AT ALL TIMES HEREAFTER in all records, deeds, documents and other writings and in all actions and proceedings, as well as in all dealings and transactions and on all occasions whatsoever, use and subscribe the said name of ${NEW} as my name in substitution for my former name of ${OLD} so relinquished as aforesaid, to the intent that I may hereafter be called, known or distinguished not by my former name of ${OLD} but by my assumed name of ${NEW} only.</li>
          <li>I AUTHORISE AND REQUIRE all persons at all times to designate, describe and address me by my assumed name of ${NEW}.</li>
        </ol>
        <p>IN WITNESS whereof I have hereunto subscribed my former and assumed names of ${OLD} and ${NEW}.</p>
        ${dated}
        <div class="dp-signs">
          <div class="dp-sign">
            <p class="dp-small">Signed as a deed by the above named ${NEW}:</p>
            ${blank(`Signature in the new name, ${o.new_name}`)}
            ${blank(`Signature in the former name, ${o.old_name}`)}
          </div>
          <div class="dp-sign">${witness(0)}</div>
        </div>`;
    }
    return `<article class="dp${o.who === "child" ? " dp-child" : ""}${opts.proof ? " dp-proof" : ""}" lang="en-GB">
      ${opts.proof ? `<p class="dp-watermark" aria-hidden="true">PROOF</p>` : ""}
      <header class="dp-head">${seal}<h2 class="dp-title">Deed of Change of Name</h2><p class="dp-sub">(Deed Poll)</p></header>
      <div class="dp-body">${body}</div>
      <p class="dp-foot">Order ${esc(o.ref || "")} · Prepared by Simply Deed Poll. Sign in front of an adult witness who is not a relative or your partner, and date the deed on the day you sign it.</p>
    </article>`;
  }

  root.Deed = { render, esc };
})(typeof window !== "undefined" ? window : globalThis);
