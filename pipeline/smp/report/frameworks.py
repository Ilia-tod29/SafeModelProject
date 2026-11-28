"""One careful sentence per non-ATLAS framework. No article or technique numbers.

Wording was checked on 2026-11-28 against primary sources:
- SPACE-SHIELD: https://spaceshield.esa.int/ ("Space Attacks and Countermeasures Engineering
  Shield (SPACE-SHIELD) is an ATT&CK like knowledge-base framework for Space Systems").
- EU AI Act: Regulation (EU) 2024/1689, Official Journal text from the EU Publications Office
  (CELEX 32024R1689): "High-risk AI systems shall be designed and developed in such a way that
  they achieve an appropriate level of accuracy, robustness, and cybersecurity"; the same
  provision lists "inputs designed to cause the AI model to make a mistake (adversarial examples
  or model evasion)" among AI-specific vulnerabilities.
- NIS2: Directive (EU) 2022/2555 (CELEX 32022L2555): Annex I "Sectors of high criticality"
  includes Space ("Operators of ground-based infrastructure ... that support the provision of
  space-based services"); essential and important entities must "take appropriate and
  proportionate technical, operational and organisational measures to manage the risks posed to
  the security of network and information systems".
- EU Space Act: European Commission page https://defence-industry-space.ec.europa.eu/eu-space-act_en
  (proposal launched 25 June 2025, "currently negotiated under the ordinary legislative
  procedure"; resilience pillar: "Tailored cybersecurity requirements"). A web search on the
  same day found no adopted text.

None of these sentences claims compliance. Re-check the EU Space Act status before reuse.
"""
from __future__ import annotations

CHECKED_ON = "2026-11-28"

SENTENCES: list[dict[str, str]] = [
    {
        "framework": "SPACE-SHIELD",
        "sentence": (
            "ESA's SPACE-SHIELD is an ATT&CK-style knowledge base of attacks and countermeasures for space "
            "systems; this assessment covers one narrow slice of that picture, the integrity of "
            "Earth-observation products and of the AI that reads them on the ground, and is meant to "
            "complement a SPACE-SHIELD threat analysis, not to stand in for one."
        ),
    },
    {
        "framework": "EU AI Act",
        "sentence": (
            "The EU AI Act requires high-risk AI systems to achieve an appropriate level of accuracy, "
            "robustness and cybersecurity, and names adversarial examples among the AI-specific "
            "vulnerabilities to address; whether a given ship-detection deployment is high-risk depends on "
            "its use, and this report is test evidence towards that requirement, not a conformity assessment."
        ),
    },
    {
        "framework": "NIS2",
        "sentence": (
            "The NIS2 Directive counts operators of ground-based infrastructure that supports space-based "
            "services among its sectors of high criticality and asks the entities it covers for appropriate "
            "and proportionate measures to manage risks to their network and information systems; "
            "robustness results for AI components of a processing chain can inform that risk management "
            "but do not by themselves show compliance."
        ),
    },
    {
        "framework": "EU Space Act",
        "sentence": (
            "The EU Space Act is a European Commission proposal that is still in the legislative procedure "
            "and is not final; as proposed, its resilience pillar would introduce tailored cybersecurity "
            "requirements for space infrastructure, so any mapping to it is provisional and must be "
            "revisited once a text is adopted."
        ),
    },
]
