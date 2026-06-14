// ─── Export Service ───────────────────────────────────────────────────────────
// Handles Excel (xlsx), CSV (built-in), and browser-print PDF exports.
// Uses SheetJS (xlsx package) for spreadsheet generation.
import * as XLSX from 'xlsx'
import type { PayrollPeriod, PayrollEntry, AttendanceRecord, Employee, SalaryAdvance } from '../types'

// ── Helpers ───────────────────────────────────────────────────────────────────
function peso(n: number) {
  return Number(n.toFixed(2))
}

function saveFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

function workbookToBlob(wb: XLSX.WorkBook): Blob {
  const buf = XLSX.write(wb, { bookType: 'xlsx', type: 'array' })
  return new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
}

function csvToBlob(csv: string): Blob {
  return new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' })
}

// ── Payroll Run Export ────────────────────────────────────────────────────────
export function exportPayrollRun(
  period: PayrollPeriod,
  entries: PayrollEntry[],
  format: 'excel' | 'csv' = 'excel'
) {
  const rows = entries.map(e => ({
    'Employee No':        e.employeeNo,
    'Employee Name':      e.employeeName,
    'Department':         e.department,
    'Position':           e.position,
    'Employment Type':    e.employmentType,
    'Scheduled Days':     e.scheduledDays,
    'Present Days':       e.presentDays,
    'Absent Days':        e.absentDays,
    'Late Days':          e.lateDays,
    'Half Days':          e.halfDays,
    'Leave Days':         e.leaveDays,
    'OT Hours':           e.overtimeHours,
    'Night Diff Hours':   e.nightDiffHours,
    'Reg. Holiday Days':  e.regularHolidayDays,
    'Sp. Holiday Days':   e.specialHolidayDays,
    'Basic Pay':          peso(e.basicPay),
    'OT Pay':             peso(e.overtimePay),
    'Reg. Holiday Pay':   peso(e.regularHolidayPay),
    'Sp. Holiday Pay':    peso(e.specialHolidayPay),
    'Night Differential': peso(e.nightDifferential),
    'Allowances':         peso(e.allowances.reduce((s, a) => s + a.amount, 0)),
    'Gross Pay':          peso(e.grossPay),
    'Late Deductions':    peso(e.lateDeductions),
    'Absence Deductions': peso(e.absenceDeductions),
    'Undertime Deductions': peso(e.undertimeDeductions),
    'SSS (Employee)':     peso(e.sssEmployee),
    'PhilHealth (Emp.)':  peso(e.philhealthEmployee),
    'Pag-IBIG (Emp.)':    peso(e.pagibigEmployee),
    'Withholding Tax':    peso(e.withholdingTax),
    'Other Deductions':   peso(e.otherDeductions.reduce((s, d) => s + d.amount, 0)),
    'Total Deductions':   peso(e.totalDeductions),
    'Net Pay':            peso(e.netPay),
    'SSS (Employer)':     peso(e.sssEmployer),
    'PhilHealth (Emp. Share)': peso(e.philhealthEmployer),
    'Pag-IBIG (Employer)': peso(e.pagibigEmployer),
    'Paid':               e.markedPaid ? 'Yes' : 'No',
  }))

  const filename = `Payroll_${period.periodNo}_${period.startDate}_${period.endDate}`

  if (format === 'csv') {
    if (!rows.length) return
    const headers = Object.keys(rows[0])
    const csv = [
      headers.join(','),
      ...rows.map(r => headers.map(h => {
        const v = String((r as Record<string, unknown>)[h] ?? '')
        return v.includes(',') ? `"${v}"` : v
      }).join(',')),
    ].join('\n')
    saveFile(csvToBlob(csv), `${filename}.csv`)
    return
  }

  const ws = XLSX.utils.json_to_sheet(rows)
  // Set column widths
  ws['!cols'] = [
    { wch: 12 }, { wch: 24 }, { wch: 16 }, { wch: 20 }, { wch: 14 },
    ...Array(10).fill({ wch: 10 }),
    ...Array(20).fill({ wch: 14 }),
  ]
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Payroll')

  // Summary sheet
  const summary = [
    ['Period No',       period.periodNo],
    ['Start Date',      period.startDate],
    ['End Date',        period.endDate],
    ['Pay Date',        period.payDate],
    ['Frequency',       period.frequency],
    ['Status',          period.status],
    ['Total Employees', period.totalEmployees],
    ['Total Gross',     peso(period.totalGross)],
    ['Total Deductions', peso(period.totalDeductions)],
    ['Total Net',       peso(period.totalNet)],
    ['Approved By',     period.approvedBy ?? ''],
    ['Approved At',     period.approvedAt ?? ''],
  ]
  const wsSummary = XLSX.utils.aoa_to_sheet(summary)
  wsSummary['!cols'] = [{ wch: 20 }, { wch: 24 }]
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary')

  saveFile(workbookToBlob(wb), `${filename}.xlsx`)
}

// ── Government Contributions Export ──────────────────────────────────────────
export function exportGovtContributions(
  period: PayrollPeriod,
  entries: PayrollEntry[],
  format: 'excel' | 'csv' = 'excel'
) {
  const sssRows = entries.map(e => ({
    'Employee No':     e.employeeNo,
    'Employee Name':   e.employeeName,
    'Department':      e.department,
    'Monthly Salary':  peso(e.basicPay),
    'SSS Employee':    peso(e.sssEmployee),
    'SSS Employer':    peso(e.sssEmployer),
    'SSS Total':       peso(e.sssEmployee + e.sssEmployer),
  }))

  const phRows = entries.map(e => ({
    'Employee No':      e.employeeNo,
    'Employee Name':    e.employeeName,
    'Monthly Salary':   peso(e.basicPay),
    'PhilHealth Emp.':  peso(e.philhealthEmployee),
    'PhilHealth Empl.': peso(e.philhealthEmployer),
    'PhilHealth Total': peso(e.philhealthEmployee + e.philhealthEmployer),
  }))

  const piRows = entries.map(e => ({
    'Employee No':     e.employeeNo,
    'Employee Name':   e.employeeName,
    'Monthly Salary':  peso(e.basicPay),
    'Pag-IBIG Emp.':   peso(e.pagibigEmployee),
    'Pag-IBIG Empl.':  peso(e.pagibigEmployer),
    'Pag-IBIG Total':  peso(e.pagibigEmployee + e.pagibigEmployer),
  }))

  const taxRows = entries.map(e => ({
    'Employee No':     e.employeeNo,
    'Employee Name':   e.employeeName,
    'Gross Pay':       peso(e.grossPay),
    'Taxable Income':  peso(e.grossPay - e.lateDeductions - e.absenceDeductions),
    'Withholding Tax': peso(e.withholdingTax),
  }))

  const filename = `GovtContributions_${period.periodNo}_${period.startDate}`

  if (format === 'csv') {
    // Export SSS only for CSV
    const headers = Object.keys(sssRows[0] ?? {})
    const csv = [headers.join(','), ...sssRows.map(r => headers.map(h => String((r as Record<string, unknown>)[h] ?? '')).join(','))].join('\n')
    saveFile(csvToBlob(csv), `${filename}_SSS.csv`)
    return
  }

  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sssRows), 'SSS')
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(phRows),  'PhilHealth')
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(piRows),  'Pag-IBIG')
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(taxRows), 'Withholding Tax')
  saveFile(workbookToBlob(wb), `${filename}.xlsx`)
}

// ── Attendance Report Export ──────────────────────────────────────────────────
export function exportAttendanceReport(
  records: AttendanceRecord[],
  startDate: string,
  endDate: string,
  format: 'excel' | 'csv' = 'excel'
) {
  const rows = records.map(r => ({
    'Date':             r.date,
    'Employee No':      r.employeeNo,
    'Employee Name':    r.employeeName,
    'Department':       r.department ?? '',
    'Status':           r.status,
    'Time In':          r.timeIn  ? new Date(r.timeIn).toLocaleTimeString('en-PH',  { hour: '2-digit', minute: '2-digit', hour12: true }) : '',
    'Time Out':         r.timeOut ? new Date(r.timeOut).toLocaleTimeString('en-PH', { hour: '2-digit', minute: '2-digit', hour12: true }) : '',
    'Minutes Late':     r.minutesLate,
    'OT Minutes':       r.overtimeMinutes,
    'Night Diff Mins':  r.nightDiffMinutes,
    'Undertime Mins':   r.undertimeMinutes,
    'Source':           r.source,
    'Notes':            r.note ?? r.correctionReason ?? '',
  }))

  const filename = `AttendanceReport_${startDate}_to_${endDate}`

  if (format === 'csv') {
    if (!rows.length) return
    const headers = Object.keys(rows[0])
    const csv = [headers.join(','), ...rows.map(r => headers.map(h => {
      const v = String((r as Record<string, unknown>)[h] ?? '')
      return v.includes(',') ? `"${v}"` : v
    }).join(','))].join('\n')
    saveFile(csvToBlob(csv), `${filename}.csv`)
    return
  }

  const ws = XLSX.utils.json_to_sheet(rows)
  ws['!cols'] = [
    { wch: 12 }, { wch: 12 }, { wch: 24 }, { wch: 16 },
    { wch: 12 }, { wch: 10 }, { wch: 10 },
    { wch: 12 }, { wch: 10 }, { wch: 14 }, { wch: 14 }, { wch: 8 }, { wch: 30 },
  ]
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Attendance')
  saveFile(workbookToBlob(wb), `${filename}.xlsx`)
}

// ── Employee Masterlist Export ────────────────────────────────────────────────
export function exportEmployeeMasterlist(
  employees: Employee[],
  format: 'excel' | 'csv' = 'excel'
) {
  const rows = employees.map(e => ({
    'Employee No':       e.employeeNo,
    'Full Name':         e.fullName,
    'First Name':        e.firstName,
    'Last Name':         e.lastName,
    'Middle Name':       e.middleName ?? '',
    'Position':          e.position,
    'Department':        e.department ?? '',
    'Employment Type':   e.employmentType ?? '',
    'Status':            e.status,
    'Hire Date':         e.hireDate ?? '',
    'Email':             e.email ?? '',
    'Phone':             e.phone ?? '',
    'Gender':            e.gender ?? '',
    'Civil Status':      e.civilStatus ?? '',
    'Tax Status':        e.taxStatus ?? '',
    'Compensation Type': e.compensationType ?? '',
    'Basic Salary':      peso(e.basicSalary),
    'Daily Rate':        e.dailyRate ? peso(e.dailyRate) : '',
    'Pay Frequency':     e.payFrequency ?? '',
    'SSS No':            e.sssNo ?? '',
    'PhilHealth No':     e.philhealthNo ?? '',
    'Pag-IBIG No':       e.pagibigNo ?? '',
    'TIN':               e.tinNo ?? '',
    'Bank Name':         e.bankName ?? '',
    'Bank Account':      e.bankAccount ?? '',
    'Emergency Contact': e.emergencyContactName ?? '',
    'Emergency Phone':   e.emergencyContactPhone ?? '',
  }))

  const filename = `EmployeeMasterlist_${new Date().toISOString().split('T')[0]}`

  if (format === 'csv') {
    if (!rows.length) return
    const headers = Object.keys(rows[0])
    const csv = [headers.join(','), ...rows.map(r => headers.map(h => {
      const v = String((r as Record<string, unknown>)[h] ?? '')
      return (v.includes(',') || v.includes('"')) ? `"${v.replace(/"/g, '""')}"` : v
    }).join(','))].join('\n')
    saveFile(csvToBlob(csv), `${filename}.csv`)
    return
  }

  const ws = XLSX.utils.json_to_sheet(rows)
  ws['!cols'] = Array(Object.keys(rows[0]).length).fill({ wch: 20 })
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Employees')
  saveFile(workbookToBlob(wb), `${filename}.xlsx`)
}

// ── Bank Disbursement Export ──────────────────────────────────────────────────
// Generates a file suitable for bulk upload to most Philippine bank portals.
// Columns: Employee Name | Bank | Account No | Net Pay
// Pass the employee list so bank details (not stored on payroll entries) can be resolved.
export function exportBankDisbursement(
  period: PayrollPeriod,
  entries: PayrollEntry[],
  employees: Employee[],
  format: 'excel' | 'csv' = 'csv'
) {
  const empMap = new Map(employees.map(e => [e.id, e]))
  const rows = entries
    .filter(e => e.netPay > 0)
    .map(e => {
      const emp = empMap.get(e.employeeId)
      return {
        'Employee No':   e.employeeNo,
        'Employee Name': e.employeeName,
        'Department':    e.department,
        'Bank Name':     emp?.bankName ?? '',
        'Account No':    emp?.bankAccount ?? '',
        'Net Pay':       peso(e.netPay),
        'Paid':          e.markedPaid ? 'Yes' : 'No',
      }
    })

  const filename = `BankDisbursement_${period.periodNo}_${period.payDate}`

  if (format === 'csv') {
    if (!rows.length) return
    const headers = Object.keys(rows[0])
    const csv = [
      headers.join(','),
      ...rows.map(r => headers.map(h => {
        const v = String((r as Record<string, unknown>)[h] ?? '')
        return (v.includes(',') || v.includes('"')) ? `"${v.replace(/"/g, '""')}"` : v
      }).join(',')),
    ].join('\n')
    saveFile(csvToBlob(csv), `${filename}.csv`)
    return
  }

  const ws = XLSX.utils.json_to_sheet(rows)
  ws['!cols'] = [{ wch: 12 }, { wch: 28 }, { wch: 18 }, { wch: 20 }, { wch: 20 }, { wch: 14 }, { wch: 6 }]
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Disbursement')
  // Summary sheet
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ['Period No',  period.periodNo],
    ['Pay Date',   period.payDate],
    ['Frequency',  period.frequency],
    ['Employees',  rows.length],
    ['Total Net',  peso(rows.reduce((s, r) => s + (r['Net Pay'] as number), 0))],
  ]), 'Summary')
  saveFile(workbookToBlob(wb), `${filename}.xlsx`)
}

// ── Salary Advance Report ─────────────────────────────────────────────────────
export function exportAdvanceReport(
  advances: SalaryAdvance[],
  format: 'excel' | 'csv' = 'excel'
) {
  const rows = advances.map(a => ({
    'Employee No':      a.employeeNo ?? '',
    'Employee Name':    a.employeeName ?? '',
    'Department':       a.department ?? '',
    'Amount':           peso(a.amount),
    'Status':           a.status,
    'Purpose':          a.purpose ?? '',
    'Requested Date':   new Date(a.requestedAt).toLocaleDateString('en-PH'),
    'Approved By':      a.approvedBy ?? '',
    'Approved Date':    a.approvedAt ? new Date(a.approvedAt).toLocaleDateString('en-PH') : '',
    'Released Date':    a.releasedAt ? new Date(a.releasedAt).toLocaleDateString('en-PH') : '',
    'Monthly Deduction': a.monthlyDeduction ? peso(a.monthlyDeduction) : '',
    'Total Repaid':     peso(a.totalRepaid),
    'Outstanding':      peso(a.outstanding),
    'Notes':            a.notes ?? '',
  }))

  const filename = `SalaryAdvances_${new Date().toISOString().split('T')[0]}`

  if (format === 'csv') {
    if (!rows.length) return
    const headers = Object.keys(rows[0])
    const csv = [headers.join(','), ...rows.map(r => headers.map(h => {
      const v = String((r as Record<string, unknown>)[h] ?? '')
      return v.includes(',') ? `"${v}"` : v
    }).join(','))].join('\n')
    saveFile(csvToBlob(csv), `${filename}.csv`)
    return
  }

  const ws = XLSX.utils.json_to_sheet(rows)
  ws['!cols'] = Array(Object.keys(rows[0]).length).fill({ wch: 18 })
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, ws, 'Advances')
  saveFile(workbookToBlob(wb), `${filename}.xlsx`)
}
