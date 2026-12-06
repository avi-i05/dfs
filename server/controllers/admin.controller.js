import { getClusterOverview, getRepairStatus, listAccounts, runReplicaRepair, setAccountDisabled } from "../services/cluster.service.js";
import { validUuid } from "../utils/validation.js";

export async function clusterOverview(req, res, next) {
  try { res.json(await getClusterOverview()); } catch (error) { next(error); }
}

export async function users(req, res, next) {
  try { res.json(await listAccounts()); } catch (error) { next(error); }
}

export async function changeUserStatus(req, res, next) {
  try {
    if (!validUuid(req.params.id)) return res.status(404).json({ error: "Account not found." });
    if (typeof req.body.disabled !== "boolean") return res.status(400).json({ error: "Choose whether to disable this account." });
    if (req.params.id === req.adminUser.id) return res.status(400).json({ error: "You cannot disable your own administrator account." });
    const updated = await setAccountDisabled(req.params.id, req.body.disabled);
    if (!updated) return res.status(404).json({ error: "Account not found or cannot be changed." });
    res.json({ updated: true, disabled: req.body.disabled });
  } catch (error) { next(error); }
}

export async function repairNow(req, res, next) {
  try {
    if (getRepairStatus().running) return res.status(409).json({ error: "Replica repair is already running.", repair: getRepairStatus() });
    res.json({ repair: await runReplicaRepair() });
  } catch (error) { next(error); }
}
