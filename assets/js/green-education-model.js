export const axes = ['التعليم والتعلّم الأخضر', 'البيئة التعليمية الخضراء', 'تنمية القدرات الخضراء', 'الشراكة المجتمعية الخضراء'];

export const goals = [
  'القضاء على الفقر', 'القضاء التام على الجوع', 'الصحة الجيدة والرفاه', 'التعليم الجيد',
  'المساواة بين الجنسين', 'المياه النظيفة والنظافة الصحية', 'طاقة نظيفة وبأسعار معقولة',
  'العمل اللائق ونمو الاقتصاد', 'الصناعة والابتكار والهياكل الأساسية', 'الحد من أوجه عدم المساواة',
  'مدن ومجتمعات محلية مستدامة', 'الاستهلاك والإنتاج المسؤولان', 'العمل المناخي',
  'الحياة تحت الماء', 'الحياة في البر', 'السلام والعدل والمؤسسات القوية', 'عقد الشراكات لتحقيق الأهداف'
];

export function achieved(measurement, links) {
  if (measurement === 'requirement') {
    return links.some(link => link.verified) ? 'متحقق' : 'لم يُوثّق بعد';
  }
  let measured = links.filter(link => link.numerator !== null);
  if (measurement === 'annual_percent') {
    measured = [...measured].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 1);
  }
  if (!measured.length) return links.length ? 'القيمة غير مدخلة' : 'لم يُوثّق بعد';
  const numerator = measured.reduce((sum, link) => sum + link.numerator, 0);
  if (measurement === 'percent' || measurement === 'annual_percent') {
    const denominator = measured.reduce((sum, link) => sum + link.denominator, 0);
    return new Intl.NumberFormat('ar-BH-u-nu-arab', {style: 'percent', maximumFractionDigits: 1}).format(numerator / denominator);
  }
  return new Intl.NumberFormat('ar-BH-u-nu-arab').format(numerator);
}
