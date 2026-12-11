import { pageUser } from "@/lib/auth";
import { db } from "@/lib/db";
import ProfileForm from "./ProfileForm";
import PasswordForm from "./PasswordForm";
import DeleteAccount from "./DeleteAccount";

export const metadata = { title: "My account" };

export default async function AccountPage() {
  const u = await pageUser("/account");
  return <><ProfileForm name={u.name} phone={u.phone ?? ""} email={u.email ?? ""} measurements={u.measurements} dob={u.dob ?? ""} anniversary={u.anniversary ?? ""} specialEvent={u.specialEvent} waOffers={!!u.phone && !!db().waConsents?.some((c) => c.userId === u.id && c.marketing)} /><PasswordForm hasPassword={!!u.passwordHash} />{u.role === "customer" && <DeleteAccount />}</>;
}
