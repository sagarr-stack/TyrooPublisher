import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export default async function DashboardPage() {
  const session = await getServerSession(authOptions);

  const [publishers, campaigns, briefs, momReports] = await Promise.all([
    prisma.publisher.count({ where: { status: 1 } }),
    prisma.campaign.count({ where: { status: 1 } }),
    prisma.brief.count({ where: { status: 1 } }),
    prisma.mOMReport.count({ where: { status: 1 } }),
  ]);

  const recentBriefs = await prisma.brief.findMany({
    where: { status: 1 },
    orderBy: { createdAt: "desc" },
    take: 5,
    select: { id: true, client: true, campaign: true, feasibilityCheck: true, createdAt: true },
  });

  const stats = [
    { label: "Publishers", value: publishers, color: "bg-blue-500", href: "/publishers" },
    { label: "Campaigns", value: campaigns, color: "bg-indigo-500", href: "/campaigns" },
    { label: "Active Briefs", value: briefs, color: "bg-violet-500", href: "/briefs" },
    { label: "MOM Reports", value: momReports, color: "bg-purple-500", href: "/mom-report" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">
          Welcome back, {session?.user?.name?.split(" ")[0]}
        </h1>
        <p className="text-gray-500 text-sm mt-1">Here&apos;s an overview of your tracker</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((s) => (
          <a
            key={s.label}
            href={s.href}
            className="card p-5 hover:shadow-md transition-shadow group"
          >
            <div className={`w-10 h-10 ${s.color} rounded-lg flex items-center justify-center mb-3`}>
              <span className="text-white text-xl font-bold">{s.value}</span>
            </div>
            <p className="text-2xl font-bold text-gray-900">{s.value}</p>
            <p className="text-sm text-gray-500 group-hover:text-blue-600 transition-colors">{s.label}</p>
          </a>
        ))}
      </div>

      {/* Recent Briefs */}
      <div className="card">
        <div className="card-header">
          <h2 className="text-base font-semibold text-gray-800">Recent Briefs</h2>
          <a href="/briefs" className="text-sm text-blue-600 hover:underline">View all</a>
        </div>
        <div className="table-container m-0 border-0 rounded-none">
          <table className="table">
            <thead>
              <tr>
                <th>Client</th>
                <th>Campaign</th>
                <th>Feasibility</th>
                <th>Date</th>
              </tr>
            </thead>
            <tbody>
              {recentBriefs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="text-center text-gray-400 py-8">No briefs yet</td>
                </tr>
              ) : (
                recentBriefs.map((b) => (
                  <tr key={b.id}>
                    <td className="font-medium">{b.client}</td>
                    <td>{b.campaign}</td>
                    <td>
                      {b.feasibilityCheck ? (
                        <span className={`badge ${
                          b.feasibilityCheck === "Doable" ? "badge-green" :
                          b.feasibilityCheck === "Not-Doable" ? "badge-red" : "badge-yellow"
                        }`}>
                          {b.feasibilityCheck}
                        </span>
                      ) : "-"}
                    </td>
                    <td className="text-gray-500 text-xs">
                      {new Date(b.createdAt).toLocaleDateString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Quick Links */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
        {[
          { label: "Add Publisher", href: "/publishers", desc: "Register a new publisher" },
          { label: "Add Brief", href: "/briefs", desc: "Log a new campaign brief" },
          { label: "MOM Report", href: "/mom-report", desc: "Update purchase reports" },
          { label: "Briefs Outreach", href: "/briefs-outreach", desc: "Track publisher outreach" },
          { label: "Publisher BD", href: "/publisher-outreach", desc: "BD outreach pipeline" },
          { label: "Client Reports", href: "/client-reporting", desc: "Upload client reports" },
        ].map((ql) => (
          <a
            key={ql.href}
            href={ql.href}
            className="card p-4 hover:shadow-md hover:border-blue-200 transition-all group"
          >
            <p className="font-medium text-gray-800 group-hover:text-blue-600 transition-colors">{ql.label}</p>
            <p className="text-xs text-gray-500 mt-0.5">{ql.desc}</p>
          </a>
        ))}
      </div>
    </div>
  );
}
