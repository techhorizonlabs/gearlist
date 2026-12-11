# Office AI services and workflow selection

**Status:** Public generic decision guide for Australian organisations.  
**Updated:** 11 December 2026.  
**Purpose:** Compare AI services for transcription and summarisation without treating vendor statements as a compliance decision. Verify current terms for the exact product, subscription, tenant, region and configuration before use.

## 1. Scale service governance

The organisation's size changes who performs the checks, not whether data handling should be understood. These bands are guidance, not legal thresholds.

| Organisation size | Proportionate service governance |
|---|---|
| 1 to 5 people | The owner records approved services and permitted information on one page. Use an organisational account for work data rather than an unmanaged personal account. |
| 6 to 20 people | Name a service owner and technology contact. Maintain a list of approved tools, plans, use cases and renewal dates. |
| 21 to 100 people | Maintain a service register, risk and privacy review, access roles, contract evidence, retention settings, user training and quarterly review. |
| More than 100 people | Use formal vendor risk, legal and security review, delegated approvals, data processing terms, identity integration, monitoring, audit, continuity, vendor exit and change management. |

## 2. Select the workflow before the vendor

For each candidate workflow, define the business outcome, user group, meeting or document type, volume, information class, input and output, reviewer, approved record location and expected retention.

For audio workflows, distinguish capture, transcription, summarisation, storage and filing. These may use separate products and data locations. Record whether the organisation needs speaker labels, timestamps, searchable transcripts, action extraction, citations, human review, offline processing or more than one simultaneous job.

Before a real workflow is approved, identify where audio, transcript, prompt, output, logs, backups, telemetry and support access are processed or stored. Compare written terms and the chosen tenant configuration, not a vendor's general marketing statement. Mark any unverified Australian processing location or contracting entity as **verify in contract or tenant**.

## 3. Workflow choices

| Workflow | Data path | Suitable when | Main checks |
|---|---|---|---|
| Managed cloud meeting transcription | The meeting platform captures and processes audio in its cloud | The organisation already has a governed meeting platform and needs integrated captions, transcript or summary | Check licence, tenant policy, recording notice, access, storage location, retention and transcript sharing. |
| Cloud transcription and summary | An approved business service receives an audio file or transcript and returns text | The organisation wants a chosen service and can control upload and access | Confirm exact plan, account type, training settings, file retention, region, subprocessors, deletion and user identity. |
| Local endpoint transcription | A local speech model processes audio on a managed device | Offline or local batch transcription is useful and the device can handle the load | Check temporary storage, encryption, model source, updates, telemetry, deletion, device access and actual run time. |
| Shared local inference | Managed devices submit authorised jobs to an organisation controlled host | Measured volume or data path warrants shared operations | Check matter access, network boundary, queue, model updates, audit, monitoring, backups, service availability and named technical owner. |
| Hybrid workflow | Capture, transcription, summary or storage are split across local and cloud services | Different steps have different capacity or data requirements | Map every transfer, service, location, retention rule and access boundary. The workflow inherits risks from each component. |

## 4. Australian service comparison

The table reflects public vendor material reviewed on 11 December 2026. It is not a legal or security assessment. An Australian customer, account or data centre does not by itself prove that every feature processes or stores information in Australia. The Australian contracting entity must be checked in the executed order form or service agreement.

| Service family | Published handling statement | Australian processing and entity | Operational notes |
|---|---|---|---|
| Microsoft 365 Copilot and Teams | Microsoft states commercial Copilot prompts and organisational data are not used to train foundation models. Tenant identity and permissions apply. Retention and audit controls depend on the subscription and configuration. | Tenant data residency is service and tenant dependent. Verify that each Copilot, Teams, audio, transcript, summary, log and support path is covered by the selected Australian residency commitment. Contracting entity: verify in agreement. | Teams recordings and transcripts may be stored in OneDrive or SharePoint. Recording, transcription and Copilot features have distinct settings. Check plan, notice, permissions, retention and Purview coverage. |
| OpenAI ChatGPT Business, Enterprise and API | OpenAI says business data is not used to train models by default. API retention and application state differ by endpoint. Some retention controls require eligibility or configuration. | Australian data residency was not established for every product, plan or endpoint reviewed. Verify the exact feature, region and contract. Contracting entity: verify in agreement. | Business workspace and API are different from consumer ChatGPT. API is not meeting capture or transcript storage by itself. Check files, audio endpoints, deletion, audit and integrations. |
| Anthropic Claude commercial services and API | Anthropic says commercial inputs and outputs are not used for training by default. Retention depends on product, API feature and contract. | Australian processing was not established for every route reviewed. Access through Anthropic, AWS, Google Cloud or Microsoft has distinct terms. Contracting entity: verify in agreement. | Not a turnkey meeting recorder. Check model route, region, retention, logs, subprocessors, organisation controls and export. |
| Google Workspace Gemini and Meet | Google states Workspace customer content is not used to train models outside the organisation without permission. Workspace access controls apply to Workspace content. | Workspace region and feature commitments depend on edition and configuration. A Google Cloud regional model endpoint does not establish Workspace Meet residency. Contracting entity: verify in agreement. | Do not substitute consumer Gemini for a governed Workspace service. Check edition, Meet artefact, Drive storage, Vault, retention, audit and sharing configuration. |
| Microsoft Azure AI and Azure OpenAI | Microsoft says prompts and completions are not used to train or improve base models. Processing semantics vary by model, region, deployment and stateful feature. | Australian region availability is model and feature specific. Global or Data Zone deployments must not be described as Australia only. Contracting entity: verify in agreement. | Check deployment type, feature state, abuse monitoring, files, logs, downstream speech service and Azure region. |
| AWS Bedrock | AWS states model providers do not access Bedrock prompts and completions through customer accounts and customer data is not used to train provider models. | Australian regions and models vary. Cross region inference can route outside the selected region or geography. Verify model, inference profile, logging and region. Contracting entity: verify in agreement. | Bedrock is a model platform, not meeting capture. IAM, CloudTrail, storage, speech service and logs each have their own retention and region settings. |
| Local Whisper or WhisperX | Open source speech recognition can run on a local device or managed host; the operator controls the processing path. | It can be designed to remain in an Australian controlled environment only if inference, telemetry, downloads, logs, backups and support access are also controlled. There is no inference provider entity for a fully offline model. | No enterprise identity or audit is supplied by default. Manage software provenance, updates, access, encryption, retention and deletion. Speaker diarisation can be wrong. |

Vendor statements change. Check the current product-specific terms and plan before relying on them. **No training by default is not the same as no retention, Australian residency or approval for a particular use.**

## 5. Service evaluation

| Dimension | Questions to answer |
|---|---|
| Data and location | Where are audio, transcript, prompt, output, logs, backups and support access processed and stored? Can the organisation choose an Australian region? Are there cross region or subprocessors? |
| Training and product use | Are inputs or outputs used to train or improve models? Does this differ between consumer, business, API, feedback or opt in settings? |
| Retention and deletion | What is retained, for how long, what can an administrator set, what survives deletion and what exceptions apply? |
| Identity and permissions | Are organisational sign in, MFA, role controls and least privilege available? Does retrieval respect source permissions? |
| Audit and records | Can the organisation review access and interaction events, export records and apply retention? Do logs avoid duplicating transcript content unnecessarily? |
| Workflow quality | Does it handle Australian accents, names, numbers, speaker overlap, timestamps, citations and required languages? How much correction is needed? |
| Contract and support | Which legal entity contracts? What are the terms, support route, incident notice, availability, exit and renewal provisions? |
| Cost and portability | Include seats, usage, storage, integration, administration, migration, training, data export and exit costs. |

An **Australian entity** and **Australian data location** are separate checks. Record the legal entity shown in the agreement. Record each service feature's processing and storage location from its current terms and configuration. If not verified, state unknown.

## 6. Transcription and summary workflow

Use synthetic, licensed or otherwise approved test material. Record the tool, plan, model, version, language, input length, region, settings and test date.

- Before the meeting, use the organisation's approved notice and permission process. Do not record by default where there is no defined purpose.
- Use one approved capture method. Avoid parallel recorders and meeting bots.
- Restrict original audio and apply its own expiry date. Do not assume speaker labels identify people correctly.
- Transcribe with timestamps where available. Check names, dates, numbers, product terms and decisions.
- Summarise from the checked transcript with a fixed structure for purpose, key points, decisions, actions, owner, due date and unresolved questions.
- Require human review of accuracy, omissions, commitments and action owners before sharing or filing.
- Store approved outputs in the organisation's designated record system. Apply a separate retention decision to audio, transcript, summary, prompts and logs.
- Test export and deletion, including recycle bins and relevant backups where applicable.
- Reassess quarterly and after material changes to plan, model, region, prompt, integration or terms.

## 7. Recommended decision

Choose the lowest complexity service that meets the approved use case and control requirements. A governed cloud service may be appropriate when the exact plan, contract, location and workflow are approved. Local inference may fit an offline or constrained data path but requires operational ownership. A shared inference host is justified only when measured usage, concurrency or data requirements support its cost and maintenance.

## References

- [OAIC guidance on commercially available AI](https://www.oaic.gov.au/privacy/privacy-guidance-for-organisations-and-government-agencies/guidance-on-privacy-and-the-use-of-commercially-available-ai-products)
- [Microsoft Copilot privacy](https://learn.microsoft.com/en-us/copilot/plan/microsoft-365-copilot-privacy)
- [Microsoft Copilot data residency](https://learn.microsoft.com/en-us/microsoft-365/enterprise/m365-dr-service-copilot)
- [Microsoft Teams recordings and transcript storage](https://learn.microsoft.com/en-us/microsoftteams/tmr-meeting-recording-change)
- [OpenAI business data privacy](https://openai.com/business-data/)
- [OpenAI API data controls](https://developers.openai.com/api/docs/guides/your-data)
- [OpenAI ChatGPT data residency](https://help.openai.com/en/articles/9903489-data-residency-and-inference-residency-for-chatgpt)
- [Anthropic commercial data training policy](https://privacy.anthropic.com/en/articles/7996868-is-my-data-used-for-model-training)
- [Anthropic API retention and zero data retention](https://docs.anthropic.com/en/docs/build-with-claude/zero-data-retention)
- [Google Workspace generative AI privacy](https://knowledge.workspace.google.com/admin/generative-ai/generative-ai-in-google-workspace-privacy-hub)
- [Google Workspace data regions](https://support.google.com/a/answer/9223653)
- [Azure OpenAI data privacy](https://learn.microsoft.com/en-us/legal/cognitive-services/openai/data-privacy)
- [Amazon Bedrock data protection](https://docs.aws.amazon.com/bedrock/latest/userguide/data-protection.html)
- [Amazon Bedrock data retention](https://docs.aws.amazon.com/bedrock/latest/userguide/data-retention.html)
- [OpenAI Whisper source](https://github.com/openai/whisper)
- [WhisperX source](https://github.com/m-bain/whisperX)

This page is licensed under [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/).
